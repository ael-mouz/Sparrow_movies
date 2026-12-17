import React from 'react';
import 'bootstrap/dist/css/bootstrap.css';

const PopUp = ({ film, onClose }) => {
    const { title, rating, summary, url } = film;
    console.log(film);
    return (
        <div className="modal d-block">
            <div className="modal-dialog modal-dialog-centered">
                <div className="modal-content">
                    <div className="modal-header">
                        <h5 className="modal-title">{title}</h5>
                        <button type="button" className="close" onClick={onClose}>
                            <span>&times;</span>
                        </button>
                    </div>
                    <div className="modal-body">
                        <p>Rating: {rating}</p>
                        <p>{summary}</p>
                    </div>
                    <div className="modal-footer">
                        <a href={url} className="btn btn-primary">
                            View Details
                        </a>
                        <button type="button" className="btn btn-secondary" onClick={onClose}>
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default PopUp;