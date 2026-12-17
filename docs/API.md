# Gloam public REST API

The same reference, with a place to create credentials, is on the site at `/developers`.

Base URL: `/api/v1`. JSON in, JSON out. Authentication: OAuth2 **client credentials**.

## Get credentials and a token

1. Log in on the website, open the Developers page (`/developers`), and create an API client. You get a `client_id`
   and a `client_secret` (shown once).
2. Exchange them for an access token (valid one hour):

```sh
curl -X POST http://localhost:8080/api/v1/oauth/token \
  -d grant_type=client_credentials -d client_id=ht_... -d client_secret=...
# or: curl -u "ht_...:SECRET" -X POST http://localhost:8080/api/v1/oauth/token
# -> {"access_token":"eyJ...","token_type":"Bearer","expires_in":3600}
```

3. Send it on every call: `Authorization: Bearer eyJ...`

## Endpoints

| Method | Path | Auth | Returns |
|---|---|---|---|
| POST | `/oauth/token` | client id + secret | access token |
| GET | `/users` | Bearer | users: `id`, `username` (`?limit=&offset=`) |
| GET | `/users/:id` | Bearer | `username`, `profile_picture_url`; `email` only for yourself |
| PATCH | `/users/:id` | Bearer, own profile only (else 403) | `username`, `email`, `password`, `profile_picture_url` |
| GET | `/movies` | none (front page) | top movies: `id`, `name` |
| GET | `/movies/:id` | Bearer | `name`, `id`, `imdb_rating`, `production_year`, `length`, `available_subtitles`, `number_of_comments` |
| GET | `/movies/:id/comments` | Bearer | comments of a movie |
| POST | `/movies/:id/comments` | Bearer | `{ "comment": "..." }` → 201 + `Location` |
| GET | `/comments` | Bearer | latest comments: `id`, `comment`, `username`, `date` |
| POST | `/comments` | Bearer | `{ "comment": "...", "movie_id": "..." }` → 201 + `Location` |
| GET | `/comments/:id` | Bearer | `comment`, `username`, `id`, `date` |
| PATCH | `/comments/:id` | Bearer, author only | `{ "comment": "...", "username": "<you>" }` |
| DELETE | `/comments/:id` | Bearer, author only | 204 |

## Why it is RESTful (for the defense)

- **Resources are nouns, HTTP methods are the verbs**: `GET /comments/:id` reads, `PATCH` updates part of it, `DELETE` removes it, `POST` to the collection creates.
- **Correct status codes**: 200, 201 + `Location` header on create, 204 on delete, 400 invalid body, 401 missing/invalid token (with `WWW-Authenticate`), 403 not yours, 404 unknown resource, 405 + `Allow` header for unsupported methods (try `curl -i -X PUT .../api/v1/movies`), 409 conflicts.
- **Stateless**: every request carries its own Bearer token; the server keeps no session for API clients. Browser cookies are ignored by `/api/v1`.
- **Uniform representation and hypermedia**: every object has `_links.self` (and related links such as `_links.comments`), so clients navigate without building URLs.
- **Cacheable/idempotent where it should be**: `GET`, `PATCH` and `DELETE` are idempotent; the token endpoint sends `Cache-Control: no-store`.

## Quick tour

```sh
TOKEN=$(curl -s -u "$ID:$SECRET" -X POST localhost:8080/api/v1/oauth/token | jq -r .access_token)
curl -s localhost:8080/api/v1/movies | jq '.movies[0]'
curl -s -H "Authorization: Bearer $TOKEN" localhost:8080/api/v1/movies/<id> | jq
curl -s -H "Authorization: Bearer $TOKEN" -X POST localhost:8080/api/v1/comments \
  -H 'content-type: application/json' -d '{"comment":"Great film","movie_id":"<id>"}' -i
curl -s -i -H "Authorization: Bearer $TOKEN" -X PATCH localhost:8080/api/v1/users/<someone-else> \
  -H 'content-type: application/json' -d '{"username":"x"}'   # 403
```
