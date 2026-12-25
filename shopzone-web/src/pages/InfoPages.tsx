import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="container page">
      <div className="card empty">
        <h1>404 — Page not found</h1>
        <p>The page you are looking for does not exist.</p>
        <Link to="/" className="btn btn-primary">Go home</Link>
      </div>
    </div>
  );
}
