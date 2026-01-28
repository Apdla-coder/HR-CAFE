/**
 * Product Rating System
 * نظام تقييم المنتجات
 */

class ProductRatingSystem {
    constructor() {
        this.currentProductId = null;
        this.currentRatings = {};
        this.customerId = null;
        this.initializeSystem();
    }

    initializeSystem() {
        // Generate or get customer ID for tracking favorites and ratings
        this.customerId = localStorage.getItem('customerId') || this.generateCustomerId();
        localStorage.setItem('customerId', this.customerId);
    }

    generateCustomerId() {
        return 'customer_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    /**
     * Show product rating modal
     */
    async showRatingModal(productId, productName) {
        this.currentProductId = productId;
        
        // Create modal HTML
        const modalHTML = `
            <div id="productRatingModal" class="fixed inset-0 bg-black bg-opacity-60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                <div class="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">
                    <div class="flex items-center gap-3 mb-6">
                        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center">
                            <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/>
                            </svg>
                        </div>
                        <h3 class="text-xl font-bold text-gray-800">تقييم المنتج</h3>
                    </div>
                    
                    <div class="space-y-4">
                        <div>
                            <p class="font-semibold text-gray-700 mb-2">${productName}</p>
                            <p class="text-sm text-gray-500">كيف تقيم هذا المنتج؟</p>
                        </div>
                        
                        <div class="flex justify-center">
                            <div class="star-rating flex gap-2" id="productStars">
                                ${this.generateStarHTML()}
                            </div>
                        </div>
                        
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">اسمك (اختياري)</label>
                            <input type="text" id="customerName" placeholder="أدخل اسمك" 
                                   class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent">
                        </div>
                        
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">تعليقك (اختياري)</label>
                            <textarea id="ratingComment" placeholder="شاركنا رأيك في المنتج..." rows="3"
                                      class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"></textarea>
                        </div>
                        
                        <div id="ratingError" class="hidden text-red-500 text-sm"></div>
                        
                        <div class="flex gap-3 mt-6">
                            <button onclick="productRatingSystem.submitRating()" 
                                    class="flex-1 bg-gradient-to-r from-orange-500 to-red-500 text-white py-3 px-6 rounded-lg font-semibold hover:shadow-lg transition-all">
                                إرسال التقييم
                            </button>
                            <button onclick="productRatingSystem.closeRatingModal()" 
                                    class="flex-1 bg-gray-300 text-gray-700 py-3 px-6 rounded-lg font-semibold hover:bg-gray-400 transition-all">
                                إلغاء
                            </button>
                        </div>
                    </div>
                    
                    <div id="existingRatings" class="mt-6">
                        <h4 class="font-semibold text-gray-700 mb-3">التقييمات السابقة</h4>
                        <div id="ratingsList" class="space-y-3 max-h-40 overflow-y-auto">
                            <p class="text-center text-gray-500 text-sm">جار تحميل التقييمات...</p>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Add modal to page
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        
        // Load existing ratings
        await this.loadProductRatings(productId);
        
        // Setup star click events
        this.setupStarEvents();
        
        // Setup modal close on backdrop click
        document.getElementById('productRatingModal').addEventListener('click', (e) => {
            if (e.target.id === 'productRatingModal') {
                this.closeRatingModal();
            }
        });
    }

    generateStarHTML() {
        let html = '';
        for (let i = 5; i >= 1; i--) {
            html += `
                <input type="radio" id="star${i}" name="rating" value="${i}" class="hidden">
                <label for="star${i}" class="text-3xl text-gray-300 cursor-pointer hover:text-yellow-400 transition-colors">⭐</label>
            `;
        }
        return html;
    }

    setupStarEvents() {
        const stars = document.querySelectorAll('#productStars input[type="radio"]');
        const labels = document.querySelectorAll('#productStars label');
        
        stars.forEach((star, index) => {
            star.addEventListener('change', () => {
                const rating = parseInt(star.value);
                this.updateStarDisplay(rating);
            });
        });
        
        labels.forEach((label, index) => {
            label.addEventListener('mouseenter', () => {
                const rating = 5 - index;
                this.previewStarDisplay(rating);
            });
        });
        
        document.getElementById('productStars').addEventListener('mouseleave', () => {
            const checkedStar = document.querySelector('#productStars input[type="radio"]:checked');
            if (checkedStar) {
                this.updateStarDisplay(parseInt(checkedStar.value));
            } else {
                this.resetStarDisplay();
            }
        });
    }

    updateStarDisplay(rating) {
        const labels = document.querySelectorAll('#productStars label');
        labels.forEach((label, index) => {
            const starValue = 5 - index;
            if (starValue <= rating) {
                label.style.color = '#fbbf24'; // yellow-400
            } else {
                label.style.color = '#d1d5db'; // gray-300
            }
        });
    }

    previewStarDisplay(rating) {
        const labels = document.querySelectorAll('#productStars label');
        labels.forEach((label, index) => {
            const starValue = 5 - index;
            if (starValue <= rating) {
                label.style.color = '#fbbf24'; // yellow-400
            } else {
                label.style.color = '#d1d5db'; // gray-300
            }
        });
    }

    resetStarDisplay() {
        const labels = document.querySelectorAll('#productStars label');
        labels.forEach((label) => {
            label.style.color = '#d1d5db'; // gray-300
        });
    }

    async loadProductRatings(productId) {
        try {
            const ratings = await db.getProductRatings(productId);
            this.displayRatings(ratings);
        } catch (error) {
            console.error('Error loading ratings:', error);
            document.getElementById('ratingsList').innerHTML = 
                '<p class="text-center text-red-500 text-sm">خطأ في تحميل التقييمات</p>';
        }
    }

    displayRatings(ratings) {
        const container = document.getElementById('ratingsList');
        
        if (!ratings || ratings.length === 0) {
            container.innerHTML = '<p class="text-center text-gray-500 text-sm">لا توجد تقييمات بعد</p>';
            return;
        }

        const ratingsHTML = ratings.map(rating => `
            <div class="bg-gray-50 rounded-lg p-3">
                <div class="flex items-center justify-between mb-2">
                    <span class="font-medium text-gray-800">${rating.customer_name || 'عميل'}</span>
                    <div class="flex items-center">
                        <span class="text-yellow-500">⭐</span>
                        <span class="text-sm font-medium ml-1">${rating.rating}/5</span>
                    </div>
                </div>
                ${rating.comment ? `<p class="text-sm text-gray-600">${rating.comment}</p>` : ''}
                <p class="text-xs text-gray-400 mt-1">${new Date(rating.created_at).toLocaleDateString('ar-EG')}</p>
            </div>
        `).join('');

        container.innerHTML = ratingsHTML;
    }

    async submitRating() {
        const rating = document.querySelector('#productStars input[type="radio"]:checked');
        const customerName = document.getElementById('customerName').value.trim();
        const comment = document.getElementById('ratingComment').value.trim();
        const errorEl = document.getElementById('ratingError');

        // Reset error
        errorEl.classList.add('hidden');

        if (!rating) {
            errorEl.textContent = 'الرجاء اختيار تقييم';
            errorEl.classList.remove('hidden');
            return;
        }

        try {
            const ratingValue = parseInt(rating.value);
            
            // Add rating to database
            await db.addProductRating(
                this.currentProductId, 
                ratingValue, 
                customerName || null, 
                comment || null
            );

            // Update product average rating
            await db.updateProductAverageRating(this.currentProductId);

            // Success
            alert('✅ شكراً لك! تم إضافة تقييمك بنجاح');
            this.closeRatingModal();
            
            // Refresh product display if needed
            if (typeof updateProductDisplay === 'function') {
                updateProductDisplay();
            }
            
        } catch (error) {
            console.error('Error submitting rating:', error);
            errorEl.textContent = 'حدث خطأ في إرسال التقييم. حاول مرة أخرى';
            errorEl.classList.remove('hidden');
        }
    }

    closeRatingModal() {
        const modal = document.getElementById('productRatingModal');
        if (modal) {
            modal.remove();
        }
        this.currentProductId = null;
    }

    /**
     * Toggle product favorite status
     */
    async toggleFavorite(productId, heartElement) {
        try {
            const isFav = await db.isFavorite(productId, this.customerId);
            
            if (isFav) {
                await db.removeFavorite(productId, this.customerId);
                heartElement.innerHTML = '🤍'; // White heart
                heartElement.setAttribute('title', 'إضافة للمفضلة');
            } else {
                await db.addFavorite(productId, this.customerId);
                heartElement.innerHTML = '❤️'; // Red heart
                heartElement.setAttribute('title', 'إزالة من المفضلة');
            }
        } catch (error) {
            console.error('Error toggling favorite:', error);
            alert('حدث خطأ في تحديث المفضلة');
        }
    }

    /**
     * Load favorites status for all products
     */
    async loadFavoritesStatus() {
        try {
            const favorites = await db.getFavorites(this.customerId);
            const favoriteIds = new Set(favorites.map(fav => fav.product_id));
            
            // Update all heart icons
            document.querySelectorAll('.favorite-heart').forEach(heart => {
                const productId = heart.getAttribute('data-product-id');
                if (favoriteIds.has(productId)) {
                    heart.innerHTML = '❤️';
                    heart.setAttribute('title', 'إزالة من المفضلة');
                } else {
                    heart.innerHTML = '🤍';
                    heart.setAttribute('title', 'إضافة للمفضلة');
                }
            });
        } catch (error) {
            console.error('Error loading favorites:', error);
        }
    }

    /**
     * Display rating stars for a product
     */
    generateProductRatingDisplay(average, count) {
        if (!average || count === 0) {
            return '<span class="text-gray-400 text-sm">لا توجد تقييمات</span>';
        }

        const fullStars = Math.floor(average);
        const hasHalfStar = average % 1 >= 0.5;
        let starsHTML = '';

        // Full stars
        for (let i = 0; i < fullStars; i++) {
            starsHTML += '<span class="text-yellow-400">⭐</span>';
        }

        // Half star
        if (hasHalfStar) {
            starsHTML += '<span class="text-yellow-400">⭐</span>';
        }

        // Empty stars
        const remainingStars = 5 - fullStars - (hasHalfStar ? 1 : 0);
        for (let i = 0; i < remainingStars; i++) {
            starsHTML += '<span class="text-gray-300">⭐</span>';
        }

        return `
            <div class="flex items-center gap-1">
                ${starsHTML}
                <span class="text-sm text-gray-600 mr-2">(${count})</span>
                <span class="text-sm text-gray-600">${average.toFixed(1)}</span>
            </div>
        `;
    }
}

// Initialize the rating system
const productRatingSystem = new ProductRatingSystem();

// Make it globally available
window.productRatingSystem = productRatingSystem;