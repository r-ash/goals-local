import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { RepoContext } from '@automerge/automerge-repo-react-hooks';
import type { Repo } from '@automerge/automerge-repo';
import { ProjectList } from './pages/ProjectList';
import { ProjectPage } from './pages/ProjectPage';

export function App({ repo, Router = HashRouter }: { repo: Repo; Router?: typeof HashRouter }) {
  return (
    <RepoContext.Provider value={repo}>
      <Router>
        <header className="border-b p-4">
          <Link to="/" className="text-2xl font-semibold">
            lf-local
          </Link>
        </header>
        <main className="mx-auto max-w-4xl p-6">
          <Routes>
            <Route path="/" element={<ProjectList />} />
            <Route path="/project/:id" element={<ProjectPage />} />
          </Routes>
        </main>
      </Router>
    </RepoContext.Provider>
  );
}
