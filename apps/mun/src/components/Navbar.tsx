import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import NavbarLogo from './navbar/NavbarLogo';
import NavbarDesktop from './navbar/NavbarDesktop';
import NavbarMobile from './navbar/NavbarMobile';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavLinks } from './navbar/NavLinks';

export default function Navbar() {
  const navLinks = useNavLinks();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  
  // Determine if we're on the homepage
  const isHomePage = location.pathname === '/';

  // Close mobile menu when route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Detect scroll to change navbar style
  useEffect(() => {
    // If not on homepage, always set scrolled to true
    if (!isHomePage) {
      setIsScrolled(true);
      return;
    }

    const handleScroll = () => {
      if (window.scrollY > 20) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Initial check
    handleScroll();
    
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isHomePage, location.pathname]);

  // Handle body scroll lock when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  // Escape closes the mobile menu
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const toggleMenu = () => setMobileMenuOpen(!mobileMenuOpen);

  // "Skip to content": move keyboard focus past the header to the page's <main>
  const skipToContent = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const main = document.querySelector('main');
    if (!main) return;
    e.preventDefault();
    main.setAttribute('tabindex', '-1');
    main.focus();
    main.scrollIntoView();
  };

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-300 border-b-0',
        isScrolled || !isHomePage
          ? 'bg-diplomatic-900 text-white backdrop-blur-md shadow-md py-2'
          : 'bg-transparent py-4'
      )}
    >
      <a
        href="#main"
        onClick={skipToContent}
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-diplomatic-900 focus:shadow-lg"
      >
        Skip to content
      </a>
      <div className="container mx-auto px-4 flex items-center justify-between">
        {/* Logo */}
        <NavbarLogo scrolled={isScrolled} />

        {/* Desktop Navigation */}
        <div className="hidden xl:flex items-center space-x-1">
          <NavbarDesktop scrolled={isScrolled} isHomePage={isHomePage} navLinks={navLinks} />
        </div>

        {/* Mobile Menu Button */}
        <div className="flex items-center xl:hidden gap-2">
          <button
            onClick={toggleMenu}
            className="p-2 text-white"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-menu"
          >
            <div className="flex flex-col justify-center w-6 h-6 space-y-1.5 relative">
              <motion.span
                animate={mobileMenuOpen ? { rotate: 45, y: 8 } : { rotate: 0, y: 0 }}
                className={cn("w-6 h-0.5 block transition-transform origin-center", 
                  "bg-white")}
              ></motion.span>
              <motion.span
                animate={mobileMenuOpen ? { opacity: 0 } : { opacity: 1 }}
                className={cn("w-6 h-0.5 block transition-opacity", 
                  "bg-white")}
              ></motion.span>
              <motion.span
                animate={mobileMenuOpen ? { rotate: -45, y: -8 } : { rotate: 0, y: 0 }}
                className={cn("w-6 h-0.5 block transition-transform origin-center", 
                  "bg-white")}
              ></motion.span>
            </div>
          </button>
        </div>
      </div>

      {/* Mobile Navigation */}
      <NavbarMobile 
        scrolled={isScrolled} 
        isMenuOpen={mobileMenuOpen} 
        toggleMenu={toggleMenu} 
        isHomePage={isHomePage} 
        navLinks={navLinks}
      />
    </header>
  );
}
