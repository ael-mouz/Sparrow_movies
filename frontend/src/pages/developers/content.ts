/** The public API reference, in both site languages. Paths are relative to /api/v1. */

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type Text = { en: string; fr: string };

export interface Endpoint {
  method: Method;
  path: string;
  auth: 'none' | 'client' | 'bearer' | 'owner';
  summary: Text;
  body?: string;
  response?: string;
}

export interface Group {
  id: string;
  title: Text;
  lead: Text;
  endpoints: Endpoint[];
}

export const GROUPS: Group[] = [
  {
    id: 'movies',
    title: { en: 'Movies', fr: 'Films' },
    lead: {
      en: 'The catalogue: the front-page list needs no token, the details of a film do.',
      fr: "Le catalogue : la liste de l'accueil n'a pas besoin de jeton, le détail d'un film si.",
    },
    endpoints: [
      {
        method: 'GET',
        path: '/movies',
        auth: 'none',
        summary: { en: 'The films on the front page, most popular first.', fr: "Les films de l'accueil, les plus populaires d'abord." },
        response: `{
  "movies": [
    { "id": "0b9c…", "name": "Nosferatu", "_links": { "self": { "href": "/api/v1/movies/0b9c…" } } }
  ],
  "_links": { "self": { "href": "/api/v1/movies" } }
}`,
      },
      {
        method: 'GET',
        path: '/movies/:id',
        auth: 'bearer',
        summary: { en: 'One film: rating, year, length, subtitles and comment count.', fr: 'Un film : note, année, durée, sous-titres et nombre de commentaires.' },
        response: `{
  "id": "0b9c…",
  "name": "Nosferatu",
  "imdb_rating": 7.9,
  "production_year": 1922,
  "length": 94,
  "available_subtitles": ["en", "fr"],
  "number_of_comments": 3,
  "summary": "A vampire leaves his castle for the port of Wisborg.",
  "cover_url": "https://gloam-cinema.vercel.app/api/img/…",
  "genres": ["Horror", "Fantasy"],
  "_links": { "self": { "href": "/api/v1/movies/0b9c…" }, "comments": { "href": "/api/v1/movies/0b9c…/comments" } }
}`,
      },
      {
        method: 'GET',
        path: '/movies/:id/comments',
        auth: 'bearer',
        summary: { en: 'Every comment on a film, newest first.', fr: "Tous les commentaires d'un film, du plus récent au plus ancien." },
      },
      {
        method: 'POST',
        path: '/movies/:id/comments',
        auth: 'bearer',
        summary: { en: 'Comment on a film. Answers 201 with a Location header.', fr: 'Commenter un film. Répond 201 avec un en-tête Location.' },
        body: '{ "comment": "The shadow on the stairs still works." }',
      },
    ],
  },
  {
    id: 'comments',
    title: { en: 'Comments', fr: 'Commentaires' },
    lead: {
      en: 'Anyone with a token can read and post. Only the author can change or delete a comment.',
      fr: "Tout détenteur d'un jeton peut lire et publier. Seul l'auteur peut modifier ou supprimer un commentaire.",
    },
    endpoints: [
      {
        method: 'GET',
        path: '/comments',
        auth: 'bearer',
        summary: { en: 'The latest comments across all films. Pages with ?limit=&offset=.', fr: 'Les derniers commentaires, tous films confondus. Pagination avec ?limit=&offset=.' },
        response: `{
  "comments": [
    {
      "id": "5f1e…",
      "comment": "The shadow on the stairs still works.",
      "username": "ada",
      "date": "2026-12-17T16:40:00.000Z",
      "_links": { "self": { "href": "/api/v1/comments/5f1e…" }, "movie": { "href": "/api/v1/movies/0b9c…" } }
    }
  ]
}`,
      },
      {
        method: 'POST',
        path: '/comments',
        auth: 'bearer',
        summary: { en: 'Post a comment on any film. Answers 201 with a Location header.', fr: "Publier un commentaire sur n'importe quel film. Répond 201 avec un en-tête Location." },
        body: '{ "comment": "Better than the remake.", "movie_id": "0b9c…" }',
      },
      { method: 'GET', path: '/comments/:id', auth: 'bearer', summary: { en: 'One comment.', fr: 'Un commentaire.' } },
      {
        method: 'PATCH',
        path: '/comments/:id',
        auth: 'owner',
        summary: { en: 'Change the text of your own comment.', fr: 'Modifier le texte de votre propre commentaire.' },
        body: '{ "comment": "Much better than the remake." }',
      },
      { method: 'DELETE', path: '/comments/:id', auth: 'owner', summary: { en: 'Delete your own comment. Answers 204.', fr: 'Supprimer votre propre commentaire. Répond 204.' } },
    ],
  },
  {
    id: 'users',
    title: { en: 'Users', fr: 'Utilisateurs' },
    lead: {
      en: 'Public profiles. An email address is only ever shown to its owner.',
      fr: "Profils publics. Une adresse e-mail n'est montrée qu'à son propriétaire.",
    },
    endpoints: [
      { method: 'GET', path: '/users', auth: 'bearer', summary: { en: 'Every user: id and username. Pages with ?limit=&offset=.', fr: 'Tous les utilisateurs : id et nom. Pagination avec ?limit=&offset=.' } },
      {
        method: 'GET',
        path: '/users/:id',
        auth: 'bearer',
        summary: { en: 'One user: username and picture, plus email when it is you.', fr: "Un utilisateur : nom et photo, plus l'e-mail quand c'est vous." },
        response: `{
  "id": "a41d…",
  "username": "ada",
  "profile_picture_url": "https://gloam-cinema.vercel.app/api/avatars/a41d….webp",
  "_links": { "self": { "href": "/api/v1/users/a41d…" } }
}`,
      },
      {
        method: 'PATCH',
        path: '/users/:id',
        auth: 'owner',
        summary: { en: 'Update your own username, email, password or picture URL.', fr: 'Modifier votre nom, e-mail, mot de passe ou URL de photo.' },
        body: '{ "username": "ada_l", "profile_picture_url": "https://example.com/me.png" }',
      },
    ],
  },
];

export const STATUSES: { code: number; text: Text }[] = [
  { code: 200, text: { en: 'It worked.', fr: 'Tout a fonctionné.' } },
  { code: 201, text: { en: 'Created. The Location header points at the new resource.', fr: 'Créé. L’en-tête Location pointe vers la nouvelle ressource.' } },
  { code: 204, text: { en: 'Deleted. No body.', fr: 'Supprimé. Pas de corps.' } },
  { code: 400, text: { en: 'The body or query is invalid. The message says which field.', fr: 'Le corps ou la requête est invalide. Le message indique le champ.' } },
  { code: 401, text: { en: 'The token is missing, expired or wrong. Ask for a new one.', fr: 'Le jeton manque, a expiré ou est faux. Demandez-en un nouveau.' } },
  { code: 403, text: { en: 'It is not yours: someone else’s profile or comment.', fr: 'Ce n’est pas à vous : le profil ou le commentaire de quelqu’un d’autre.' } },
  { code: 404, text: { en: 'No resource has that id.', fr: 'Aucune ressource n’a cet identifiant.' } },
  { code: 405, text: { en: 'That method is not allowed here. The Allow header lists the ones that are.', fr: 'Cette méthode n’est pas permise ici. L’en-tête Allow liste celles qui le sont.' } },
  { code: 409, text: { en: 'The username or email is already taken.', fr: 'Le nom ou l’e-mail est déjà pris.' } },
  { code: 429, text: { en: 'Too many requests. Wait for the time in the Retry-After header.', fr: 'Trop de requêtes. Attendez le temps indiqué par l’en-tête Retry-After.' } },
];
