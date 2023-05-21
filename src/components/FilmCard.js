import React from 'react';
import TrailerPopup from './TrailerPopup';
import DownloadModal from './DownloadPopup';
import 'bootstrap/dist/css/bootstrap.css';
import './FilmCard.css';
import RemoveRedEyeIcon from '@mui/icons-material/RemoveRedEye';
import StarIcon from '@mui/icons-material/Star';
import LinkIcon from '@mui/icons-material/Link';

const FilmCard = ({ film, openPopUp }) => {
    const { title, year, rating, medium_cover_image, url, yt_trailer_code, torrents } = film;
    const handleSeeMore = () => {
        openPopUp(film);
    };

    if (!medium_cover_image) {
        return null;
    }

    return (
        <div className="card mb-3">
            <div className="d-flex justify-content-between align-item-center" style={{fontWeight:'bold'}}>
                <span className="rounded px-2 py-1 text-sm mr-4">
                    {year}
                </span>
                <span className="rounded px-2 py-1 text-sm">
                     {rating} <StarIcon />
                </span>
            </div>
            <img className="card-img-top" src={medium_cover_image} alt={title} />
            <div className="card-body">
                <h5 className="card-title" style={{ height: '70px' }}>{title}</h5>
                <button className="btn btn-primary mb-2 form-control" onClick={handleSeeMore}>
                    <RemoveRedEyeIcon /> See More
                </button>
                <a href={url} className="btn btn-info form-control mb-2 mr-2">
                    <LinkIcon />View Details
                </a>
                <TrailerPopup trailerCode={yt_trailer_code} />
                <DownloadModal torrents={torrents} />
            </div>
        </div>
    );
};

export default FilmCard;
