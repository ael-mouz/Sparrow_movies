import React from 'react';
import 'bootstrap/dist/css/bootstrap.css';

const Header = ({ onSearch, onFilterChange }) => {
    const handleSearchChange = (event) => {
        onSearch(event.target.value);
    };

    const handleFilterChange = (event) => {
        onFilterChange(event.target.value);
    };

    return (
        <header className="bg-dark py-4">
            <div className="container d-flex justify-content-between align-items-center">
                <h1 className="text-white fs-4 fw-bold">YTS Films</h1>
                <div className="d-flex align-items-center">
                    <input
                        type="text"
                        placeholder="Search..."
                        className="form-control me-2"
                        onChange={handleSearchChange}
                    />
                    <select
                        className="form-select bg-light text-dark"
                        onChange={handleFilterChange}
                    >
                        <option value="">All</option>
                        <option value="720p">720p</option>
                        <option value="1080p">1080p</option>
                        <option value="2160p">2160p</option>
                        <option value="3D">3D</option>
                    </select>
                </div>
            </div>
        </header>
    );
};

export default Header;

