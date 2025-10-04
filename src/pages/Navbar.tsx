// NOTE: To prevent the fixed navbar from covering your content, add a top padding to your main content (e.g., <div className="pt-20">...</div>) matching the navbar height.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

function isAuthenticated() {
    return !!localStorage.getItem('token');
}

function NavLink({ to, setOpen, children }: { to: string; setOpen: React.Dispatch<React.SetStateAction<boolean>>; children: React.ReactNode }) {
    const location = useLocation();
    const isActive = location.pathname === to ||
        (to !== '/' && location.pathname.startsWith(to));

    return (
        <Link
            to={to}
            onClick={() => { setOpen(false) }}
            className={`transition-colors ${isActive
                ? 'text-blue-500'
                : 'text-white hover:text-blue-600'
                }`}
        >
            {children}
        </Link>
    );
}

const Navbar = () => {
    const [open, setOpen] = useState(false);
    const [auth, setAuth] = useState(isAuthenticated());
    const navigate = useNavigate();

    useEffect(() => {
        const handleStorage = () => setAuth(isAuthenticated());
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setAuth(false);
        navigate('/login');
    };

    return (
        <nav className="fixed top-0 left-0 w-full z-50 border-b border-gray-200 bg-white/95 backdrop-blur">
            <div className="max-w-7xl mx-auto flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                    <Link to="/" onClick={() => { setOpen(false) }} className="flex items-center">
                        <img src="/MedTech_logo.png" alt="MedTech Logo" style={{ height: '48px', width: 'auto' }} />
                    </Link>
                    <span className="hidden sm:inline text-gray-900 font-semibold">MedTech</span>
                </div>

                <div onClick={() => { setOpen(!open) }} className='lg:hidden'>
                    {open ? (
                        <div className="border border-gray-300 text-gray-700 p-1 flex items-center justify-center w-8 h-8 rounded-md font-semibold">X</div>
                    ) : (
                        <span className="material-icons text-gray-700">menu</span>
                    )}
                </div>

                <div className={`absolute lg:static top-14 left-0 bg-white lg:bg-transparent px-4 lg:px-0 w-full lg:w-auto ${open ? '' : 'hidden'} lg:block`}>
                    <ul className="lg:flex lg:items-center lg:gap-6 grid grid-cols-2 gap-4 py-3 lg:py-0 text-sm">
                        <li><NavLink to="/" setOpen={setOpen}>Home</NavLink></li>
                        <li><NavLink to="/diagnosis" setOpen={setOpen}>Diagnosis</NavLink></li>
                        <li><NavLink to="/reasoning" setOpen={setOpen}>Insights</NavLink></li>
                        <li><NavLink to="/about" setOpen={setOpen}>About Us</NavLink></li>
                        <li><NavLink to="/contact" setOpen={setOpen}>Contact Us</NavLink></li>
                        {!auth && <li><a href="/login" className="text-gray-700 hover:text-blue-600">Login</a></li>}
                        {!auth && <li><a href="/register" className="text-gray-700 hover:text-blue-600">Register</a></li>}
                        {auth && <li><button onClick={handleLogout} className="text-gray-700 hover:text-blue-600 bg-transparent border-none cursor-pointer">Logout</button></li>}
                    </ul>
                </div>
            </div>
        </nav>
    );
};

export default Navbar;