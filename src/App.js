import React, { useState, useEffect } from "react";
import Header from "./components/Header";
import MovieList from "./components/MovieList";
import PopUp from "./components/PopUp";
// import TrailerPopup from "./components/TrailerPopup";
// import DownloadModal from "./components/DownloadPopup";
import { fetchMovies } from "./services/ytsAPI";
import 'bootstrap/dist/css/bootstrap.css';

const App = () => {
  const [movies, setMovies] = useState([]);
  const [selectedFilm, setSelectedFilm] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const fetchMoviesData = async () => {
      const moviesData = await fetchMovies(20, 1, filter, 0, searchTerm);
      setMovies(moviesData);
    };

    fetchMoviesData();
  }, [searchTerm, filter]);

  const openPopUp = (film) => {
    setSelectedFilm(film);
  };

  const closePopUp = () => {
    setSelectedFilm(null);
  };

  const handleSearch = (term) => {
    setSearchTerm(term);
  };

  const handleFilterChange = (value) => {
    setFilter(value);
  };

  return (
    <div>
      <Header onSearch={handleSearch} onFilterChange={handleFilterChange} />
      <MovieList movies={movies} openPopUp={openPopUp} />
      {selectedFilm && <PopUp film={selectedFilm} onClose={closePopUp} />}
    </div>
  );
};

export default App;
// TrailerPopup={TrailerPopup} DownloadModal={DownloadModal}