import { createBrowserRouter } from 'react-router';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/library/LibraryPage';
import { ErrorPage } from './pages/ErrorPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <ErrorPage />,
    // shown only while the first page's code loads
    hydrateFallbackElement: <div className="min-h-dvh bg-night" />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'developers', lazy: () => import('./pages/developers/DevelopersPage').then((m) => ({ Component: m.DevelopersPage })) },
      { path: 'reset-password', lazy: () => import('./pages/auth/ResetPasswordPage').then((m) => ({ Component: m.ResetPasswordPage })) },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', lazy: () => import('./pages/auth/LoginPage').then((m) => ({ Component: m.LoginPage })) },
          { path: 'register', lazy: () => import('./pages/auth/RegisterPage').then((m) => ({ Component: m.RegisterPage })) },
          { path: 'forgot-password', lazy: () => import('./pages/auth/ForgotPasswordPage').then((m) => ({ Component: m.ForgotPasswordPage })) },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: 'library', element: <LibraryPage /> },
          { path: 'movies/:id', lazy: () => import('./pages/movie/MoviePage').then((m) => ({ Component: m.MoviePage })) },
          { path: 'coming-soon', lazy: () => import('./pages/soon/ComingSoonPage').then((m) => ({ Component: m.ComingSoonPage })) },
          { path: 'watchlist', lazy: () => import('./pages/watchlist/WatchlistPage').then((m) => ({ Component: m.WatchlistPage })) },
          { path: 'people/:id', lazy: () => import('./pages/people/PersonPage').then((m) => ({ Component: m.PersonPage })) },
          { path: 'profile/stubs', lazy: () => import('./pages/profile/StubsPage').then((m) => ({ Component: m.StubsPage })) },
          { path: 'profile/year', lazy: () => import('./pages/profile/YearPage').then((m) => ({ Component: m.YearPage })) },
          { path: 'profile', lazy: () => import('./pages/profile/ProfilePage').then((m) => ({ Component: m.ProfilePage })) },
          { path: 'users/:id', lazy: () => import('./pages/profile/UserPage').then((m) => ({ Component: m.UserPage })) },
          { path: 'rooms', lazy: () => import('./pages/rooms/RoomsPage').then((m) => ({ Component: m.RoomsPage })) },
          { path: 'rooms/:id', lazy: () => import('./pages/rooms/RoomPage').then((m) => ({ Component: m.RoomPage })) },
          { path: 'join/:code', lazy: () => import('./pages/rooms/JoinPage').then((m) => ({ Component: m.JoinPage })) },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
