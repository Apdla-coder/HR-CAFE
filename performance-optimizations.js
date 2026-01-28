/**
 * Performance Optimizations Script
 * Enhances frontend performance through lazy loading, caching, and optimization techniques
 */

// Lazy Loading Images with Intersection Observer
(function() {
    if ('IntersectionObserver' in window) {
        const imageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    if (img.dataset.src) {
                        img.src = img.dataset.src;
                        img.removeAttribute('data-src');
                    }
                    observer.unobserve(img);
                }
            });
        });

        // Observe all images with data-src attribute
        document.querySelectorAll('img[data-src]').forEach(img => {
            imageObserver.observe(img);
        });
    }
})();

// Cache API responses
const apiCache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCachedResponse(key) {
    const cached = apiCache.get(key);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return cached.data;
    }
    apiCache.delete(key);
    return null;
}

function setCachedResponse(key, data) {
    apiCache.set(key, {
        data: data,
        timestamp: Date.now()
    });
}

// Debounce function for performance
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Throttle function for performance
function throttle(func, limit) {
    let inThrottle;
    return function(...args) {
        if (!inThrottle) {
            func.apply(this, args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    };
}

// Monitor Performance Metrics
if (window.PerformanceObserver) {
    try {
        const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                if (entry.duration > 3000) {
                    console.warn(`⚠️ Slow operation detected: ${entry.name} took ${entry.duration.toFixed(2)}ms`);
                }
            }
        });
        observer.observe({ entryTypes: ['measure', 'navigation', 'resource'] });
    } catch (e) {
        console.log('Performance monitoring not available');
    }
}

// Request Animation Frame for smooth animations
let scrollHandler;
window.addEventListener('scroll', () => {
    if (scrollHandler) return;
    scrollHandler = requestAnimationFrame(() => {
        // Handle scroll-based optimizations
        scrollHandler = null;
    });
}, { passive: true });

// Optimize DOM operations
const batchDOM = {
    queue: [],
    scheduled: false,
    
    schedule(callback) {
        this.queue.push(callback);
        if (!this.scheduled) {
            this.scheduled = true;
            requestAnimationFrame(() => {
                this.queue.forEach(cb => cb());
                this.queue = [];
                this.scheduled = false;
            });
        }
    }
};

// Optimize network requests
const networkOptimizer = {
    active: 0,
    max: 6,
    queue: [],
    
    request(url, options) {
        return new Promise((resolve, reject) => {
            const makeRequest = () => {
                this.active++;
                fetch(url, options)
                    .then(resolve)
                    .catch(reject)
                    .finally(() => {
                        this.active--;
                        if (this.queue.length > 0) {
                            const next = this.queue.shift();
                            makeRequest.call(this);
                        }
                    });
            };
            
            if (this.active < this.max) {
                makeRequest();
            } else {
                this.queue.push(null);
            }
        });
    }
};

console.log('✅ Performance optimizations loaded');
