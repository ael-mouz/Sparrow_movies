import React from 'react';
import 'bootstrap/dist/css/bootstrap.css';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';

const DownloadModal = ({ torrents }) => {
    const [isDownloadModalOpen, setIsDownloadModalOpen] = React.useState(false);
    const handleDownloadTorrent = () => {
        setIsDownloadModalOpen(true);
    };
    const closeDownloadModal = () => {
        setIsDownloadModalOpen(false);
    };
    return (
        <>
            <button className="btn btn-success form-control mb-2" onClick={handleDownloadTorrent}>
               <CloudDownloadIcon /> Download Torrent
            </button>
            {isDownloadModalOpen && (
                <div className="modal show" tabIndex="-1" role="dialog" style={{ display: 'block' }}>
                    <div className="modal-dialog modal-dialog-centered" role="document">
                        <div className="modal-content">
                            <div className="modal-header">
                                <h5 className="modal-title">Download Torrent</h5>
                                <button type="button" className="close" onClick={closeDownloadModal}>
                                    <span aria-hidden="true">&times;</span>
                                </button>
                            </div>
                            <div className="modal-body">
                                {torrents && torrents.map((torrent, index) => (
                                    <div key={index}>
                                        <p>Quality: {torrent.quality}</p>
                                        <p>Size: {torrent.size}</p>
                                        <a href={torrent.url} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
                                            Download
                                        </a>
                                        <hr />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default DownloadModal;

// import React from 'react';
// import 'bootstrap/dist/css/bootstrap.css';

// const DownloadModal = ({ torrents }) => {
//     const [isDownloadModalOpen, setIsDownloadModalOpen] = React.useState(false);
//     console.log(torrents);
//     const handleDownloadTorrent = () => {
//         setIsDownloadModalOpen(true);
//     };
//     const closeDownloadModal = () => {
//         setIsDownloadModalOpen(false);
//     };
//     return (
//         <>
//             <button className="btn btn-warning mb-2" onClick={handleDownloadTorrent}>
//                 Download Torrent
//             </button>
//             {isDownloadModalOpen && (
//                 <div className="modal show" tabIndex="-1" role="dialog" style={{ display: 'block' }}>
//                     <div className="modal-dialog modal-dialog-centered" role="document">
//                         <div className="modal-content">
//                             <div className="modal-header">
//                                 <h5 className="modal-title">Download Torrent</h5>
//                                 <button type="button" className="close" onClick={closeDownloadModal}>
//                                     <span aria-hidden="true">&times;</span>
//                                 </button>
//                             </div>
//                             <div className="modal-body">
//                                 {torrents && torrents.map((torrent, index) => (
//                                     <div key={index}>
//                                         <p>Quality: {torrent.quality}</p>
//                                         <p>Size: {torrent.size}</p>
//                                         <a href={torrent.url} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
//                                             Download
//                                         </a>
//                                         <hr />
//                                     </div>
//                                 ))}
//                             </div>
//                         </div>
//                     </div>
//                 </div>
//                 )}
//         </>
//     );
// };

// export default DownloadModal;
