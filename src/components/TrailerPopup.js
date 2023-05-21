import React, { useState } from 'react';
import 'bootstrap/dist/css/bootstrap.css';
import YouTubeIcon from '@mui/icons-material/YouTube';

const TrailerPopup = ({ trailerCode }) => {
    const [isOpen, setIsOpen] = useState(false);

    const openTrailerPopup = () => {
        setIsOpen(true);
    };

    const closeTrailerPopup = () => {
        setIsOpen(false);
    };

    return (
        <>
            <button className="btn btn-danger form-control mb-2" onClick={openTrailerPopup}>
                <YouTubeIcon /> Watch Trailer
            </button>

            {isOpen && (
                <div className="modal show" tabIndex="-1" role="dialog" style={{ display: 'block' }}>
                    <div className="modal-dialog modal-dialog-centered modal-xl" role="document">
                        <div className="modal-content">
                            <div className="modal-header">
                                <h5 className="modal-title">Trailer</h5>
                                <button type="button" className="close" onClick={closeTrailerPopup}>
                                    <span aria-hidden="true">&times;</span>
                                </button>
                            </div>
                            <div className="modal-body">
                                <iframe
                                    className="w-100"
                                    height="500"
                                    src={`https://www.youtube.com/embed/${trailerCode}?autoplay=1`}
                                    title="Trailer"
                                    frameBorder="0"
                                    allowFullScreen
                                ></iframe>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default TrailerPopup;


