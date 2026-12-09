// lf-local demo deployment (resource-group scope). See infra/README.md.
//
//   web          -> Azure Static Web App (Free): the Vite build, uploaded by deploy.sh
//   sync-server  -> Container App, exactly 1 replica, Azure Files volume at /app/data
//   importer     -> Container App, scales to zero when idle
//
// Deployed in two stages by deploy.sh: deployApps=false creates the registry (and everything else
// the apps need), the images are then built into it with `az acr build`, and deployApps=true
// creates the two Container Apps. That way an app is never created pointing at a missing image.

targetScope = 'resourceGroup'

@description('Short prefix for resource names (lowercase letters and digits).')
@maxLength(10)
param name string = 'lfdemo'

@description('Region for everything except the Static Web App.')
param location string = resourceGroup().location

@description('Static Web Apps are only offered in a few regions.')
@allowed(['westeurope', 'westus2', 'centralus', 'eastus2', 'eastasia'])
param staticWebAppLocation string = 'eastus2'

@description('Create the Container Apps (needs the images to be in the registry already).')
param deployApps bool = true

@description('Tag of the lf-sync-server and lf-importer images in the registry.')
param imageTag string = 'latest'

@description('Maximum importer replicas under load (it scales to zero when idle).')
param importerMaxReplicas int = 3

var suffix = uniqueString(resourceGroup().id)
var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

// ---------------------------------------------------------------------------------------------
// Shared: logs, registry, identity used to pull from it
// ---------------------------------------------------------------------------------------------

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${name}-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: '${name}acr${suffix}'
  location: location
  sku: { name: 'Basic' }
  properties: { adminUserEnabled: false }
}

resource pullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${name}-pull'
  location: location
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(acr.id, pullIdentity.id, acrPullRoleId)
  scope: acr
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
    principalId: pullIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// ---------------------------------------------------------------------------------------------
// Sync-server storage: an Azure Files share mounted at /app/data
// ---------------------------------------------------------------------------------------------

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: take('${name}st${suffix}', 24)
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
  }
}

resource fileService 'Microsoft.Storage/storageAccounts/fileServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource syncShare 'Microsoft.Storage/storageAccounts/fileServices/shares@2023-05-01' = {
  parent: fileService
  name: 'sync-data'
  properties: { shareQuota: 5 }
}

// ---------------------------------------------------------------------------------------------
// Container Apps environment (Consumption)
// ---------------------------------------------------------------------------------------------

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${name}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

resource envSyncStorage 'Microsoft.App/managedEnvironments/storages@2024-03-01' = {
  parent: env
  name: 'sync-data'
  properties: {
    azureFile: {
      accountName: storage.name
      accountKey: storage.listKeys().keys[0].value
      shareName: syncShare.name
      accessMode: 'ReadWrite'
    }
  }
}

var registries = [
  {
    server: acr.properties.loginServer
    identity: pullIdentity.id
  }
]
var identity = {
  type: 'UserAssigned'
  userAssignedIdentities: { '${pullIdentity.id}': {} }
}

// ---------------------------------------------------------------------------------------------
// sync-server: automerge-repo relay. Exactly one replica: it keeps documents in memory and on disk,
// and two relays would not see each other's peers.
// ---------------------------------------------------------------------------------------------

resource syncApp 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: '${name}-sync'
  location: location
  identity: identity
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      registries: registries
      ingress: {
        external: true
        targetPort: 3030
        transport: 'auto' // HTTP/1.1 with WebSocket upgrade
        allowInsecure: false
      }
    }
    template: {
      containers: [
        {
          name: 'sync-server'
          image: '${acr.properties.loginServer}/lf-sync-server:${imageTag}'
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'PORT', value: '3030' }
            { name: 'DATA_DIR', value: '/app/data' }
          ]
          volumeMounts: [{ volumeName: 'data', mountPath: '/app/data' }]
          probes: [
            {
              type: 'Liveness'
              httpGet: { path: '/health', port: 3030 }
              periodSeconds: 30
            }
          ]
        }
      ]
      scale: { minReplicas: 1, maxReplicas: 1 }
      volumes: [{ name: 'data', storageType: 'AzureFile', storageName: envSyncStorage.name }]
    }
  }
}

// ---------------------------------------------------------------------------------------------
// importer: FastAPI PJNZ import/export. Stateless, scales to zero (first request after idle waits
// for a replica to start).
// ---------------------------------------------------------------------------------------------

resource importerApp 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: '${name}-importer'
  location: location
  identity: identity
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      registries: registries
      ingress: {
        external: true
        targetPort: 8000
        transport: 'auto'
        allowInsecure: false
      }
    }
    template: {
      containers: [
        {
          name: 'importer'
          image: '${acr.properties.loginServer}/lf-importer:${imageTag}'
          resources: { cpu: json('1.0'), memory: '2Gi' }
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/health', port: 8000 }
              periodSeconds: 2
              failureThreshold: 30
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: importerMaxReplicas
        rules: [
          {
            name: 'http'
            http: { metadata: { concurrentRequests: '10' } }
          }
        ]
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Web: Static Web App. Content is uploaded by deploy.sh (SWA CLI), not linked to a repo.
// ---------------------------------------------------------------------------------------------

resource web 'Microsoft.Web/staticSites@2023-12-01' = {
  name: '${name}-web'
  location: staticWebAppLocation
  sku: { name: 'Free', tier: 'Free' }
  properties: {}
}

output acrName string = acr.name
output acrLoginServer string = acr.properties.loginServer
output staticWebAppName string = web.name
output webUrl string = 'https://${web.properties.defaultHostname}'
output syncUrl string = deployApps ? 'wss://${syncApp!.properties.configuration.ingress.fqdn}' : ''
output importerUrl string = deployApps
  ? 'https://${importerApp!.properties.configuration.ingress.fqdn}'
  : ''
