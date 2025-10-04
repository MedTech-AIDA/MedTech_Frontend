const Footer = () => {
    return (
        <footer className="border-t border-gray-200 bg-white">
            <div className="max-w-7xl mx-auto px-4 py-6">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <img src="/MedTech_logo.png" alt="MedTech logo" style={{ height: '28px', width: 'auto' }} />
                        <span className="text-sm text-gray-600">MedTech</span>
                    </div>
                    <nav className="text-xs text-gray-500">
                        <a href="#" className="hover:text-blue-600">Privacy Policy</a>
                        <span className="px-2 text-gray-300">|</span>
                        <a href="#" className="hover:text-blue-600">Terms</a>
                        <span className="px-2 text-gray-300">|</span>
                        <a href="#" className="hover:text-blue-600">Contact</a>
                    </nav>
                </div>
                <div className="mt-4 text-center text-xs text-gray-400">© {new Date().getFullYear()} MedTech</div>
            </div>
        </footer>
    )
}

export default Footer
