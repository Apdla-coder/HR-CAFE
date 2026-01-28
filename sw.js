// Service Worker for push notifications
const CACHE_NAME = 'voro-qr-v1';
const urlsToCache = [
    './',
    './index.html',
    './admin.html',
    './captain-requests.html',
    './menu.html',
    './assets/css/tailwind.css',
    './config.js',
    './database.js',
    './manifest.json'
];

// Install event
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                return cache.addAll(urlsToCache);
            })
            .catch(error => {
                console.error('Cache installation failed:', error);
            })
    );
});

// Fetch event
self.addEventListener('fetch', event => {
    event.respondWith(
        caches.match(event.request)
            .then(response => {
                // Return cached version or fetch from network
                return response || fetch(event.request);
            })
    );
});

// Push event - Handle incoming push notifications
self.addEventListener('push', event => {
    const options = {
        body: 'استدعاء كابتن جديد',
        icon: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🔔</text></svg>',
        badge: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🍽️</text></svg>',
        vibrate: [200, 100, 200, 100, 200], // Stronger vibration pattern
        actions: [
            {
                action: 'view',
                title: 'عرض الطلب',
                icon: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>👁️</text></svg>'
            },
            {
                action: 'close',
                title: 'إغلاق',
                icon: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>❌</text></svg>'
            }
        ],
        requireInteraction: true,
        silent: false,
        renotify: true,
        tag: 'captain-request',
        timestamp: Date.now(),
        dir: 'rtl',
        lang: 'ar'
    };

    let title = 'استدعاء كابتن جديد';
    let data = {};

    if (event.data) {
        try {
            data = event.data.json();
            title = data.title || title;
            options.body = data.body || options.body;
            options.tag = `captain-request-${data.requestId || Date.now()}`;
            options.data = data;
        } catch (error) {
            console.error('Error parsing push data:', error);
        }
    }

    event.waitUntil(
        self.registration.showNotification(title, options)
    );
});

// Notification click event
self.addEventListener('notificationclick', event => {
    event.notification.close();

    if (event.action === 'view') {
        // Open or focus the app window
        event.waitUntil(
            clients.matchAll({ type: 'window' }).then(clientList => {
                // Check if app is already open
                for (const client of clientList) {
                    if (client.url.includes('captain-requests.html') && 'focus' in client) {
                        return client.focus();
                    }
                }
                // If not open, open new window
                if (clients.openWindow) {
                    return clients.openWindow('./captain-requests.html');
                }
            })
        );
    } else if (event.action === 'close') {
        // Just close the notification (already done above)
        return;
    } else {
        // Default action - open the app
        event.waitUntil(
            clients.matchAll({ type: 'window' }).then(clientList => {
                for (const client of clientList) {
                    if (client.url.includes('captain-requests.html') && 'focus' in client) {
                        return client.focus();
                    }
                }
                if (clients.openWindow) {
                    return clients.openWindow('./captain-requests.html');
                }
            })
        );
    }
});

// Background sync for when connection is restored
self.addEventListener('sync', event => {
    if (event.tag === 'background-sync') {
        event.waitUntil(
            checkForNewRequests()
        );
    } else if (event.tag === 'check-requests') {
        event.waitUntil(
            checkForNewRequests()
        );
    }
});

// Periodic background sync (runs even when browser is closed)
self.addEventListener('activate', event => {
    event.waitUntil(setupPeriodicSync());
});

async function setupPeriodicSync() {
    try {
        // Keep service worker alive
        keepServiceWorkerAlive();
        
        // Start continuous background checking
        startBackgroundTimer();
        
        // Set up push message listener for external triggers
        setupPushMessageHandler();
        
        console.log('✅ Aggressive background system initialized');
    } catch (error) {
        console.error('Background sync setup failed:', error);
    }
}

// Keep service worker alive aggressively
function keepServiceWorkerAlive() {
    console.log('🔒 Initializing Service Worker lock system...');
    
    // 1. Continuous heartbeat
    const heartbeatInterval = setInterval(() => {
        console.log('💓 Service Worker heartbeat - staying alive');
        
        // Force some activity to keep SW active
        self.registration.update();
        
        // Try to acquire a lock to prevent termination
        if ('locks' in navigator) {
            navigator.locks.request('sw-keepalive', () => {
                // Lock acquired, SW should stay active
                return new Promise(() => {}); // Never resolve to keep lock
            });
        }
    }, 5000); // Every 5 seconds (more aggressive)
    
    // 2. Keep SW active with fake network requests
    const keepAliveInterval = setInterval(() => {
        fetch('/sw-keepalive', { 
            method: 'HEAD',
            cache: 'no-cache' 
        }).catch(() => {
            // Ignore errors, this is just to keep SW active
        });
    }, 15000);
    
    // 3. Prevent SW from going idle
    const idlePreventInterval = setInterval(() => {
        // Create a fake promise that never resolves
        self.waitUntil(new Promise(() => {}));
    }, 30000);
    
    // 4. Aggressive wake-up on any event
    self.addEventListener('message', (event) => {
        console.log('📨 Received message - SW is active:', event.data);
    });
    
    // Store intervals for potential cleanup
    self.keepAliveIntervals = {
        heartbeat: heartbeatInterval,
        keepAlive: keepAliveInterval,
        idlePrevention: idlePreventInterval
    };
}

// Enhanced push message handler
function setupPushMessageHandler() {
    self.addEventListener('message', event => {
        if (event.data && event.data.type === 'FORCE_CHECK') {
            console.log('🔥 Forced check requested');
            checkForNewRequests();
        }
    });
}

// Continuous background timer - MORE AGGRESSIVE
function startBackgroundTimer() {
    console.log('🚀 Starting aggressive background checking...');
    
    // Check immediately
    checkForNewRequests();
    
    // Multiple timers for redundancy
    // Timer 1: Every 15 seconds (primary)
    const primaryTimer = setInterval(() => {
        checkForNewRequests();
    }, 15000);
    
    // Timer 2: Every 30 seconds (backup)
    const backupTimer = setInterval(() => {
        checkForNewRequests();
    }, 30000);
    
    // Timer 3: Every 60 seconds (fallback)
    const fallbackTimer = setInterval(() => {
        checkForNewRequests();
    }, 60000);
    
    // Store timer references
    self.backgroundTimers = {
        primary: primaryTimer,
        backup: backupTimer,
        fallback: fallbackTimer
    };
    
    console.log('✅ Multiple background timers started (15s, 30s, 60s)');
}

// Check for new captain requests in background
async function checkForNewRequests() {
    try {
        console.log('🔄 Checking for new captain requests...');
        
        const response = await fetch('/config.js');
        if (!response.ok) return;
        
        // Import config to get Supabase details
        const supabaseUrl = 'https://putgtsdgeyqyptamwpnx.supabase.co';
        const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB1dGd0c2RnZXlxeXB0YW13cG54Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjczODMxMzAsImV4cCI6MjA4Mjk1OTEzMH0.bo30DP6UxtpHSvKTCwtaUmkJR8aT-BNEhyrW35IKsVE';
        
        // Check for new captain requests
        const requestsResponse = await fetch(`${supabaseUrl}/rest/v1/captain_requests?status=eq.pending&order=created_at.desc&limit=5`, {
            headers: {
                'apikey': supabaseKey,
                'Content-Type': 'application/json'
            }
        });
        
        if (requestsResponse.ok) {
            const requests = await requestsResponse.json();
            
            // Check if there are new requests (compared to last check)
            const lastCheckTime = await getLastCheckTime();
            const newRequests = requests.filter(req => new Date(req.created_at) > lastCheckTime);
            
            if (newRequests.length > 0) {
                // Show notification for new requests
                await self.registration.showNotification('استدعاءات كابتن جديدة! 🔔', {
                    body: `لديك ${newRequests.length} استدعاء${newRequests.length > 1 ? 'ات' : ''} جديد${newRequests.length > 1 ? 'ة' : ''}`,
                    icon: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🔔</text></svg>',
                    badge: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🍽️</text></svg>',
                    vibrate: [200, 100, 200, 100, 200, 100, 200],
                    actions: [
                        {
                            action: 'view',
                            title: 'عرض الطلبات',
                            icon: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>👁️</text></svg>'
                        }
                    ],
                    requireInteraction: true,
                    silent: false,
                    renotify: true,
                    tag: 'new-captain-requests',
                    timestamp: Date.now(),
                    dir: 'rtl',
                    lang: 'ar',
                    data: {
                        url: './captain-requests.html',
                        requestCount: newRequests.length
                    }
                });
                
                // Update last check time
                await setLastCheckTime(new Date());
            }
        }
    } catch (error) {
        console.error('Background sync error:', error);
    }
}

// Get last check time from IndexedDB
async function getLastCheckTime() {
    try {
        const db = await openDB();
        const transaction = db.transaction(['settings'], 'readonly');
        const store = transaction.objectStore('settings');
        const result = await store.get('lastCheckTime');
        return result ? new Date(result) : new Date(0);
    } catch (error) {
        return new Date(0);
    }
}

// Set last check time in IndexedDB
async function setLastCheckTime(time) {
    try {
        const db = await openDB();
        const transaction = db.transaction(['settings'], 'readwrite');
        const store = transaction.objectStore('settings');
        await store.put(time.toISOString(), 'lastCheckTime');
    } catch (error) {
        console.error('Error setting last check time:', error);
    }
}

// Open IndexedDB for settings
function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('VoroQRSettings', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('settings')) {
                db.createObjectStore('settings');
            }
        };
    });
}

// Handle message from main thread
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});