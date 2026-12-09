"""Stand-ins for the few `azure` names the Avenir packages import at module load.

SpectrumCommon/AvenirCommon import `azure.storage.blob` (blob storage) and
`azure.core.exceptions.ResourceNotFoundError` unconditionally, but a PJNZ import never touches
blob storage. Installing the real packages in Pyodide drags in azure-core, cryptography, cffi,
requests and friends (~3.5 MB) for nothing, so we register these stubs in `sys.modules` instead.
Anything that actually tries to use blob storage fails loudly.

Import this module before anything from SpectrumCommon / AvenirCommon / Tools.
"""

from __future__ import annotations

import sys
import types


class ResourceNotFoundError(Exception):
    """Never raised here; exists so `except ResourceNotFoundError:` clauses still compile."""


class _Unavailable:
    def __init__(self, *args, **kwargs):
        raise RuntimeError("Azure blob storage is not available in the offline (Pyodide) importer")

    @classmethod
    def from_connection_string(cls, *args, **kwargs):
        return cls()


class BlobServiceClient(_Unavailable):
    pass


class BlobClient(_Unavailable):
    pass


def _module(name: str, **attrs) -> types.ModuleType:
    mod = types.ModuleType(name)
    mod.__path__ = []  # a package, so submodule imports resolve via sys.modules
    mod.__dict__.update(attrs)
    sys.modules[name] = mod
    return mod


def install() -> None:
    if "azure" in sys.modules:
        return
    _module("azure")
    _module("azure.core")
    _module("azure.core.exceptions", ResourceNotFoundError=ResourceNotFoundError)
    _module("azure.storage")
    _module("azure.storage.blob", BlobServiceClient=BlobServiceClient, BlobClient=BlobClient)


install()
