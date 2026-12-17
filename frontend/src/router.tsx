import { createBrowserRouter } from 'react-router';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/library/LibraryPage';
import { MoviePage } from './pages/movie/MoviePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { UserPage } from './pages/profile/UserPage';
import { JoinPage } from './pages/rooms/JoinPage';
import { RoomPage } from './pages/rooms/RoomPage';
import { RoomsPage } from './pages/rooms/RoomsPage';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: 'library', element: <LibraryPage /> },
          { path: 'movies/:id', element: <MoviePage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'users/:id', element: <UserPage /> },
          { path: 'rooms', element: <RoomsPage /> },
          { path: 'rooms/:id', element: <RoomPage /> },
          { path: 'join/:code', element: <JoinPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
