import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="glass mx-auto my-auto max-w-md p-8 text-center">
      <h1 className="text-2xl font-semibold">404</h1>
      <p className="mt-2 text-white/75">This screening doesn&apos;t exist.</p>
      <Link to="/" className="mt-6 inline-block underline">
        Back to the lobby
      </Link>
    </section>
  );
}
