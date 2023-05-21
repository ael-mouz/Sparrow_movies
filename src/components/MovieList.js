import React from 'react';
import FilmCard from './FilmCard';
import 'bootstrap/dist/css/bootstrap.css';

const MovieList = ({ movies, openPopUp, TrailerPopup ,DownloadModal}) => {
    return (
        <div className="container mt-4">
            <div className="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
                {movies.map((film) => (
                    <div key={film.id} className="col">
                        <FilmCard film={film} openPopUp={openPopUp} />
                    </div>
                ))}
            </div>
        </div>
    );
};

export default MovieList;
// openTrailerPopup={TrailerPopup} DownloadModal={DownloadModal}