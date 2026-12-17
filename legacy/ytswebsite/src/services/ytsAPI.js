const BASE_URL = "https://yts.mx/api/v2";

export const fetchMovies = async (limit = 20, page = 1, quality = "All", minimum_rating = 0, query_term = "") => {
  try {
    const url = new URL(`${BASE_URL}/list_movies.json`);
    url.searchParams.append("limit", limit);
    url.searchParams.append("page", page);
    url.searchParams.append("quality", quality);
    url.searchParams.append("minimum_rating", minimum_rating);
    url.searchParams.append("query_term", query_term);

    const response = await fetch(url);
    const data = await response.json();
    return Array.isArray(data.data.movies) ? data.data.movies : [];
  } catch (error) {
    console.error("Error:", error);
    return [];
  }
};
