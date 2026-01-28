/**
 * نظام الطلبات للعملاء
 * Customer Order System
 */

class OrderSystem {
    constructor() {
        this.cart = JSON.parse(localStorage.getItem('cart')) || [];
        this.isCartOpen = false;
        this.restaurantId = localStorage.getItem('restaurantId');
        
        // نظام ملف العميل الشخصي
        this.customerProfile = this.loadCustomerProfile();
        this.availableTables = JSON.parse(localStorage.getItem('availableTables')) || [];
        
        this.init();
    }

    async init() {
        // Check online ordering status first
        const orderingStatus = await this.checkOnlineOrderingStatus();
        if (!orderingStatus.enabled) {
            this.hideOrderingElements();
            this.showOrderingDisabledMessage(orderingStatus.message);
            return;
        }

        // If ordering is enabled, make sure all elements are visible
        this.showOrderingElements();
        
        this.createCartUI();
        this.updateCartDisplay();
        this.attachEventListeners();
        
        // تحميل الطاولات المتاحة مع إعادة المحاولة
        this.initializeTables();
    }

    /**
     * إنشاء واجهة السلة
     */
    createCartUI() {
        if (!document.body) {
            setTimeout(() => this.createCartUI(), 100);
            return;
        }
        
        // تجنب الإنشاء المتكرر
        if (document.getElementById('cart-float')) {
            return;
        }
        // إضافة مؤشر حالة الاتصال
        this.createConnectionStatus();
        
        // إنشاء أيقونة السلة العائمة
        const cartFloat = document.createElement('div');
        cartFloat.id = 'cart-float';
        cartFloat.innerHTML = `
            <div class="cart-icon" onclick="orderSystem.toggleCart()">
                🛒
                <span class="cart-count">${this.cart.length}</span>
            </div>
        `;
        
        // إنشاء نافذة السلة
        const cartModal = document.createElement('div');
        cartModal.id = 'cart-modal';
        cartModal.className = 'cart-modal';
        cartModal.innerHTML = this.getCartHTML();
        
        document.body.appendChild(cartFloat);
        document.body.appendChild(cartModal);
        
        this.addCartStyles();
    }

    /**
     * إضافة الأنماط CSS للسلة
     */
    addCartStyles() {
        const style = document.createElement('style');
        style.textContent = `
            #cart-float {
                position: fixed;
                bottom: 20px;
                right: 20px;
                z-index: 1000;
                background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
                border-radius: 50%;
                width: 60px;
                height: 60px;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 4px 20px rgba(249, 115, 22, 0.4);
                cursor: pointer;
                transition: all 0.3s ease;
            }
            
            #cart-float:hover {
                transform: scale(1.1);
                box-shadow: 0 6px 25px rgba(249, 115, 22, 0.6);
            }
            
            .cart-icon {
                color: white;
                font-size: 24px;
                position: relative;
            }
            
            .cart-count {
                position: absolute;
                top: -8px;
                right: -8px;
                background: #dc2626;
                color: white;
                border-radius: 50%;
                width: 20px;
                height: 20px;
                font-size: 12px;
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: bold;
            }
            
            .cart-modal {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.5);
                z-index: 2000;
                display: none;
                align-items: center;
                justify-content: center;
                backdrop-filter: blur(5px);
            }
            
            .cart-content {
                background: white;
                border-radius: 15px;
                max-width: 500px;
                width: 90%;
                max-height: 80vh;
                overflow-y: auto;
                position: relative;
            }
            
            .cart-header {
                background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
                color: white;
                padding: 20px;
                border-radius: 15px 15px 0 0;
                display: flex;
                justify-content: space-between;
                align-items: center;
            }
            
            .cart-close {
                background: none;
                border: none;
                color: white;
                font-size: 24px;
                cursor: pointer;
                width: 30px;
                height: 30px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: background 0.3s;
            }
            
            .cart-close:hover {
                background: rgba(255, 255, 255, 0.2);
            }
            
            .cart-items {
                padding: 20px;
                max-height: 300px;
                overflow-y: auto;
            }
            
            .cart-item {
                display: flex;
                align-items: center;
                padding: 15px;
                border-bottom: 1px solid #e5e7eb;
                gap: 15px;
            }
            
            .cart-item:last-child {
                border-bottom: none;
            }
            
            .cart-item-info {
                flex: 1;
            }
            
            .cart-item-name {
                font-weight: bold;
                margin-bottom: 5px;
            }
            
            .cart-item-details {
                font-size: 14px;
                color: #666;
            }
            
            .cart-item-price {
                font-weight: bold;
                color: #f97316;
            }
            
            .cart-item-controls {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .cart-btn {
                background: #f97316;
                color: white;
                border: none;
                width: 30px;
                height: 30px;
                border-radius: 50%;
                cursor: pointer;
                font-size: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            
            .cart-btn:hover {
                background: #ea580c;
            }
            
            .cart-total {
                padding: 20px;
                border-top: 2px solid #e5e7eb;
                background: #f9fafb;
            }
            
            .cart-total-row {
                display: flex;
                justify-content: space-between;
                font-size: 18px;
                font-weight: bold;
                color: #f97316;
            }
            
            .order-form {
                padding: 20px;
                border-top: 1px solid #e5e7eb;
            }
            
            .form-group {
                margin-bottom: 15px;
            }
            
            .form-label {
                display: block;
                margin-bottom: 5px;
                font-weight: bold;
                color: #333;
            }
            
            .form-input {
                width: 100%;
                padding: 10px;
                border: 1px solid #ddd;
                border-radius: 8px;
                font-size: 16px;
                box-sizing: border-box;
            }
            
            .form-input:focus {
                border-color: #f97316;
                outline: none;
                box-shadow: 0 0 0 3px rgba(249, 115, 22, 0.1);
            }
            
            .order-btn {
                width: 100%;
                background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
                color: white;
                border: none;
                padding: 15px;
                border-radius: 8px;
                font-size: 18px;
                font-weight: bold;
                cursor: pointer;
                transition: all 0.3s ease;
            }
            
            .order-btn:hover {
                transform: translateY(-2px);
                box-shadow: 0 8px 20px rgba(249, 115, 22, 0.4);
            }
            
            .order-btn:disabled {
                background: #ccc;
                cursor: not-allowed;
                transform: none;
                box-shadow: none;
            }
            
            .empty-cart {
                text-align: center;
                padding: 40px 20px;
                color: #666;
            }
            
            .empty-cart-icon {
                font-size: 48px;
                margin-bottom: 15px;
                opacity: 0.5;
            }
        `;
        
        document.head.appendChild(style);
    }

    /**
     * إضافة منتج للسلة
     */
    async addToCart(product, selectedSize = null, selectedFlavor = null, quantity = 1, specialRequests = null) {
        // Check if online ordering is enabled
        const orderingStatus = await this.checkOnlineOrderingStatus();
        if (!orderingStatus.enabled) {
            this.showOrderingDisabledMessage(orderingStatus.message);
            return false;
        }

        // حساب السعر بناء على الحجم المختار
        let finalPrice = product.price;
        if (selectedSize && product.sizes_prices) {
            try {
                const sizes = typeof product.sizes_prices === 'string' ? 
                    JSON.parse(product.sizes_prices) : product.sizes_prices;
                const sizeInfo = sizes.find(s => s.size === selectedSize);
                if (sizeInfo) {
                    finalPrice = sizeInfo.price;
                }
            } catch (e) {
            }
        }
        
        // إضافة تكلفة النكهة إذا كانت موجودة
        if (selectedFlavor && product.flavors) {
            try {
                const flavors = typeof product.flavors === 'string' ? 
                    JSON.parse(product.flavors) : product.flavors;
                // افتراض أن النكهات المميزة لها تكلفة إضافية 5 ج.م
                if (selectedFlavor === 'مميز') {
                    finalPrice += 5;
                }
            } catch (e) {
            }
        }
        
        const cartItem = {
            id: product.id,
            name: product.name,
            price: finalPrice,
            image: product.image,
            quantity: quantity,
            selectedSize: selectedSize,
            selectedFlavor: selectedFlavor,
            specialRequests: specialRequests,
            totalPrice: finalPrice * quantity,
            timestamp: Date.now()
        };

        // التحقق إذا كان المنتج موجود بنفس المواصفات
        const existingIndex = this.cart.findIndex(item => 
            item.id === product.id && 
            item.selectedSize === selectedSize && 
            item.selectedFlavor === selectedFlavor &&
            item.specialRequests === specialRequests
        );

        if (existingIndex > -1) {
            // زيادة الكمية
            this.cart[existingIndex].quantity += quantity;
            this.cart[existingIndex].totalPrice = this.cart[existingIndex].quantity * this.cart[existingIndex].price;
        } else {
            // إضافة منتج جديد
            this.cart.push(cartItem);
        }

        this.saveCart();
        this.updateCartDisplay();
        this.showAddToCartNotification(product.name);
    }

    /**
     * حفظ السلة في localStorage
     */
    saveCart() {
        localStorage.setItem('cart', JSON.stringify(this.cart));
    }

    /**
     * تحديث عرض السلة
     */
    updateCartDisplay() {
        const cartCount = document.querySelector('.cart-count');
        const cartModal = document.getElementById('cart-modal');
        
        if (cartCount) {
            cartCount.textContent = this.cart.length;
            cartCount.style.display = this.cart.length > 0 ? 'flex' : 'none';
        }
        
        if (cartModal) {
            cartModal.innerHTML = this.getCartHTML();
        }
    }

    /**
     * الحصول على HTML الخاص بالسلة
     */
    getCartHTML() {
        if (this.cart.length === 0) {
            return `
                <div class="cart-content">
                    <div class="cart-header">
                        <h3>🛒 السلة</h3>
                        <button class="cart-close" onclick="orderSystem.toggleCart()">×</button>
                    </div>
                    <div class="empty-cart">
                        <div class="empty-cart-icon">🛒</div>
                        <p>السلة فارغة</p>
                        <p>أضف بعض المنتجات اللذيذة!</p>
                    </div>
                </div>
            `;
        }

        const total = this.cart.reduce((sum, item) => sum + item.totalPrice, 0);
        const itemsHTML = this.cart.map((item, index) => `
            <div class="cart-item">
                <div class="cart-item-info">
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-details">
                        ${item.selectedSize ? `الحجم: ${item.selectedSize}` : ''}
                        ${item.selectedFlavor ? `النكهة: ${item.selectedFlavor}` : ''}
                    </div>
                    <div class="cart-item-price">${item.totalPrice.toFixed(2)} ج.م</div>
                </div>
                <div class="cart-item-controls">
                    <button class="cart-btn" onclick="orderSystem.decreaseQuantity(${index})">-</button>
                    <span>${item.quantity}</span>
                    <button class="cart-btn" onclick="orderSystem.increaseQuantity(${index})">+</button>
                    <button class="cart-btn" onclick="orderSystem.removeItem(${index})" style="background: #dc2626; margin-left: 10px;">🗑</button>
                </div>
            </div>
        `).join('');

        return `
            <div class="cart-content">
                <div class="cart-header">
                    <h3>🛒 السلة (${this.cart.length})</h3>
                    <button class="cart-close" onclick="orderSystem.toggleCart()">×</button>
                </div>
                <div class="cart-items">
                    ${itemsHTML}
                </div>
                <div class="cart-total">
                    <div class="cart-total-row">
                        <span>الإجمالي:</span>
                        <span>${total.toFixed(2)} ج.م</span>
                    </div>
                </div>
                <div class="order-form">
                    <div class="form-group">
                        <label class="form-label">الطاولة *</label>
                        <select class="form-input" id="table-select" required>
                            <option value="">اختر الطاولة</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label">اسمك (اختياري)</label>
                        <input type="text" class="form-input" id="customer-name" placeholder="اسمك" value="${this.customerProfile.customerName || ''}">
                    </div>
                    <div class="form-group">
                        <label class="form-label">رقم الواتس اب (اختياري)</label>
                        <input type="tel" class="form-input" id="customer-phone" placeholder="رقم الواتس اب" value="${this.customerProfile.customerPhone || ''}">
                    </div>
                    <div class="form-group">
                        <label class="form-label">ملاحظات (اختياري)</label>
                        <textarea class="form-input" id="order-notes" rows="3" placeholder="أي ملاحظات خاصة..."></textarea>
                    </div>
                    <button class="order-btn" onclick="orderSystem.submitOrder()">
                        إرسال الطلب (${total.toFixed(2)} ج.م)
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * فتح/إغلاق السلة
     */
    toggleCart() {
        const cartModal = document.getElementById('cart-modal');
        this.isCartOpen = !this.isCartOpen;
        cartModal.style.display = this.isCartOpen ? 'flex' : 'none';
        
        // عند فتح السلة، تأكد من تحميل الطاولات
        if (this.isCartOpen) {
            this.ensureTablesLoaded();
        }
    }

    /**
     * التأكد من تحميل الطاولات
     */
    async ensureTablesLoaded() {
        const tableSelect = document.getElementById('table-select');
        if (tableSelect && tableSelect.options.length <= 1) {
            await this.initializeTables();
        }
    }

    /**
     * زيادة كمية المنتج
     */
    increaseQuantity(index) {
        this.cart[index].quantity += 1;
        this.cart[index].totalPrice = this.cart[index].quantity * this.cart[index].price;
        this.saveCart();
        this.updateCartDisplay();
    }

    /**
     * تقليل كمية المنتج
     */
    decreaseQuantity(index) {
        if (this.cart[index].quantity > 1) {
            this.cart[index].quantity -= 1;
            this.cart[index].totalPrice = this.cart[index].quantity * this.cart[index].price;
            this.saveCart();
            this.updateCartDisplay();
        }
    }

    /**
     * حذف منتج من السلة
     */
    removeItem(index) {
        this.cart.splice(index, 1);
        this.saveCart();
        this.updateCartDisplay();
    }

    /**
     * إرسال الطلب
     */
    async submitOrder() {
        // Check if online ordering is enabled
        const orderingStatus = await this.checkOnlineOrderingStatus();
        if (!orderingStatus.enabled) {
            this.showOrderingDisabledMessage(orderingStatus.message);
            return false;
        }

        const selectedTable = document.getElementById('table-select').value;
        const customerName = document.getElementById('customer-name').value.trim();
        const customerPhone = document.getElementById('customer-phone').value.trim();
        const notes = document.getElementById('order-notes').value.trim();

        if (!selectedTable) {
            alert('من فضلك اختر الطاولة');
            return;
        }

        if (this.cart.length === 0) {
            alert('السلة فارغة');
            return;
        }

        try {
            const orderBtn = document.querySelector('.order-btn');
            orderBtn.disabled = true;
            orderBtn.textContent = 'جاري إرسال الطلب...';

            const total = this.cart.reduce((sum, item) => sum + item.totalPrice, 0);
            
            // الحصول على restaurant_id
            const restaurantId = new URLSearchParams(window.location.search).get('restaurant_id');
            
            // تحليل بيانات الطاولة المختارة
            const tableData = JSON.parse(selectedTable);
            
            // حفظ بيانات العميل في الملف الشخصي
            this.customerProfile.customerName = customerName || this.customerProfile.customerName;
            this.customerProfile.customerPhone = customerPhone || this.customerProfile.customerPhone;
            this.saveCustomerProfile();
            
            const orderData = {
                restaurant_id: restaurantId,
                table_id: tableData.id,
                table_number: tableData.table_number,
                customer_id: this.customerProfile.customerId, // إضافة معرف العميل
                customer_name: customerName || null,
                customer_phone: customerPhone || null,
                notes: notes || null,
                total_amount: total,
                items: this.cart.map(item => ({
                    product_id: item.id,
                    product_name: item.name, // إضافة اسم المنتج للكاشير
                    quantity: item.quantity,
                    selected_size: item.selectedSize,
                    selected_flavor: item.selectedFlavor,
                    item_price: item.price,
                    total_price: item.totalPrice,
                    special_requests: item.specialRequests
                }))
            };

            // إرسال الطلب إلى قاعدة البيانات
            // تحقق من صحة product IDs
            const invalidProducts = orderData.items.filter(item => {
                const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
                const numericIdRegex = /^\d+$/; // للأرقام البسيطة
                
                return !uuidRegex.test(item.product_id) && 
                       !numericIdRegex.test(item.product_id);
            });
            
            if (invalidProducts.length > 0) {
                throw new Error(`Invalid product IDs found: ${invalidProducts.length} منتجات غير صحيحة`);
            }
            
            if (!window.db || !window.db.createOrder) {
                throw new Error('Database connection not available');
            }
            
            // إرسال الطلب لقاعدة البيانات
            const createdOrder = await window.db.createOrder(orderData);
            // تنبيه فوري للكاشير (إذا كان في نفس النافذة)
            if (window.cashierSystem && window.cashierSystem.refreshOrders) {
                window.cashierSystem.refreshOrders();
            }
            
            // رسالة نجاح
            alert('تم إرسال طلبك بنجاح! 🎉\nسيتم تحضيره في أقرب وقت\nرقم الطاولة: ' + tableData.table_number);
            
            // مسح السلة
            this.cart = [];
            this.saveCart();
            this.updateCartDisplay();
            this.toggleCart();
            
        } catch (error) {
            alert('حدث خطأ في إرسال الطلب. حاول مرة أخرى.');
            
            const orderBtn = document.querySelector('.order-btn');
            orderBtn.disabled = false;
            const total = this.cart.reduce((sum, item) => sum + item.totalPrice, 0);
            orderBtn.textContent = `إرسال الطلب (${total.toFixed(2)} ج.م)`;
        }
    }

    /**
     * إظهار تنبيه إضافة المنتج
     */
    showAddToCartNotification(productName) {
        // إنشاء تنبيه مؤقت
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #10b981;
            color: white;
            padding: 15px 20px;
            border-radius: 8px;
            z-index: 3000;
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
            transform: translateX(400px);
            transition: transform 0.3s ease;
        `;
        notification.textContent = `✅ تمت إضافة ${productName} للسلة`;
        
        document.body.appendChild(notification);
        
        // إظهار التنبيه
        setTimeout(() => {
            notification.style.transform = 'translateX(0)';
        }, 100);
        
        // إخفاء التنبيه
        setTimeout(() => {
            notification.style.transform = 'translateX(400px)';
            setTimeout(() => {
                document.body.removeChild(notification);
            }, 300);
        }, 3000);
    }

    /**
     * تهيئة نظام الطاولات مع إعادة المحاولة
     */
    async initializeTables() {
        // تحقق إذا كان العميل محجوز طاولة
        if (this.isTableLocked()) {
            this.setupLockedTable();
            return;
        }
        
        // حاول تحميل من الكاش أولاً
        if (this.loadTablesFromCache()) {
            return;
        }
        
        // إعادة المحاولة مع انتظار قاعدة البيانات
        await this.loadTablesWithRetry();
    }

    /**
     * تحميل الطاولات مع إعادة المحاولة
     */
    async loadTablesWithRetry(maxRetries = 5) {
        let attempts = 0;
        
        while (attempts < maxRetries) {
            attempts++;
            try {
                // انتظار تحميل قاعدة البيانات
                if (!window.db) {
                    await this.waitForDatabase();
                }
                
                if (window.db && window.db.getAvailableTables) {
                    const restaurantId = new URLSearchParams(window.location.search).get('restaurant_id');
                    const result = await window.db.getAvailableTables(restaurantId);
                    
                    if (result.success && result.data) {
                        this.populateTableSelect(result.data);
                        return; // نجح التحميل
                    } else {
                    }
                } else {
                }
            } catch (error) {
            }
            
            // انتظار ثانيتين قبل إعادة المحاولة
            if (attempts < maxRetries) {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }
        this.showTableLoadError();
    }

    /**
     * انتظار تحميل قاعدة البيانات
     */
    async waitForDatabase(timeout = 10000) {
        const startTime = Date.now();
        
        while (!window.db && (Date.now() - startTime) < timeout) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        
        if (!window.db) {
            throw new Error('Database not loaded within timeout');
        }
    }

    /**
     * إظهار خطأ تحميل الطاولات
     */
    showTableLoadError() {
        const tableSelect = document.getElementById('table-select');
        if (tableSelect) {
            tableSelect.innerHTML = `
                <option value="">❌ خطأ في تحميل الطاولات</option>
                <option value="refresh">🔄 إعادة تحميل</option>
            `;
            
            tableSelect.addEventListener('change', (e) => {
                if (e.target.value === 'refresh') {
                    location.reload();
                }
            });
        }
    }

    /**
     * تحميل الطاولات المتاحة (النسخة المبسطة)
     */
    async loadAvailableTables() {
        try {
            if (!window.db || !window.db.getAvailableTables) {
                return;
            }
            
            const restaurantId = new URLSearchParams(window.location.search).get('restaurant_id');
            const result = await window.db.getAvailableTables(restaurantId);
            
            if (result.success && result.data) {
                this.populateTableSelect(result.data);
            } else {
            }
        } catch (error) {
        }
    }

    /**
     * ملء قائمة الطاولات
     */
    populateTableSelect(tables) {
        const tableSelect = document.getElementById('table-select');
        if (!tableSelect) {
            return;
        }
        
        // مسح الخيارات الموجودة (عدا الخيار الافتراضي)
        tableSelect.innerHTML = '<option value="">اختر الطاولة</option>';
        
        // إضافة الطاولات المتاحة
        tables.forEach(table => {
            const option = document.createElement('option');
            const tableData = {
                id: table.id,
                table_number: table.table_number,
                area: table.area,
                capacity: table.capacity,
                is_vip: table.is_vip
            };
            option.value = JSON.stringify(tableData);
            option.textContent = `طاولة ${table.table_number} - ${table.area} (${table.capacity} أشخاص)${table.is_vip ? ' 👑' : ''}`;
            tableSelect.appendChild(option);
        });
        // حفظ الطاولات في localStorage لعدم الحاجة لريفريش
        localStorage.setItem('availableTables', JSON.stringify(tables));
        this.availableTables = tables;
        
        // إضافة مستمع تغيير الطاولة
        tableSelect.addEventListener('change', (e) => {
            if (e.target.value && !this.isTableLocked()) {
                const tableData = JSON.parse(e.target.value);
                this.lockTableForCustomer(tableData);
                this.setupLockedTable();
            }
        });
    }

    /**
     * إعداد الطاولة المحجوزة
     */
    setupLockedTable() {
        const tableSelect = document.getElementById('table-select');
        if (!tableSelect) return;
        
        // إظهار فقط الطاولة المحجوزة
        const lockedTable = {
            id: this.customerProfile.tableId,
            table_number: this.customerProfile.tableNumber,
            area: 'محجوزة لك',
            capacity: '',
            is_vip: false
        };
        
        tableSelect.innerHTML = `
            <option value='${JSON.stringify(lockedTable)}' selected>
                🔒 طاولة ${this.customerProfile.tableNumber} - محجوزة لك
            </option>
        `;
        
        tableSelect.disabled = true;
        
        // إضافة زر إلغاء الحجز للمطور (مخفي)
        this.addUnlockButton();
    }

    /**
     * إضافة زر إلغاء الحجز (مخفي - للمطور)
     */
    addUnlockButton() {
        if (document.getElementById('unlock-table-btn')) return;
        
        const tableSelect = document.getElementById('table-select');
        const unlockBtn = document.createElement('button');
        unlockBtn.id = 'unlock-table-btn';
        unlockBtn.type = 'button';
        unlockBtn.textContent = '🔓';
        unlockBtn.style.cssText = `
            position: absolute;
            right: 5px;
            top: 50%;
            transform: translateY(-50%);
            background: #ef4444;
            color: white;
            border: none;
            border-radius: 4px;
            width: 30px;
            height: 30px;
            cursor: pointer;
            z-index: 10;
            opacity: 0.3;
        `;
        
        unlockBtn.addEventListener('click', () => {
            if (confirm('هل تريد إلغاء حجز الطاولة؟')) {
                this.unlockTable();
                tableSelect.disabled = false;
                unlockBtn.remove();
            }
        });
        
        tableSelect.parentNode.style.position = 'relative';
        tableSelect.parentNode.appendChild(unlockBtn);
    }

    /**
     * تحميل ملف العميل الشخصي
     */
    loadCustomerProfile() {
        const restaurantId = new URLSearchParams(window.location.search).get('restaurant_id');
        const profileKey = `customerProfile_${restaurantId}`;
        const saved = localStorage.getItem(profileKey);
        
        if (saved) {
            const profile = JSON.parse(saved);
            return profile;
        }
        
        // ملف جديد
        const newProfile = {
            customerId: this.generateCustomerId(),
            tableId: null,
            tableNumber: null,
            customerName: null,
            customerPhone: null,
            isTableLocked: false,
            createdAt: new Date().toISOString()
        };
        
        this.saveCustomerProfile(newProfile);
        return newProfile;
    }

    /**
     * حفظ ملف العميل الشخصي
     */
    saveCustomerProfile(profile = null) {
        const profileToSave = profile || this.customerProfile;
        const restaurantId = new URLSearchParams(window.location.search).get('restaurant_id');
        const profileKey = `customerProfile_${restaurantId}`;
        
        localStorage.setItem(profileKey, JSON.stringify(profileToSave));
    }

    /**
     * توليد معرف عميل فريد
     */
    generateCustomerId() {
        return 'customer_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    /**
     * حجز طاولة للعميل
     */
    lockTableForCustomer(tableData) {
        this.customerProfile.tableId = tableData.id;
        this.customerProfile.tableNumber = tableData.table_number;
        this.customerProfile.isTableLocked = true;
        this.customerProfile.lockedAt = new Date().toISOString();
        
        this.saveCustomerProfile();
    }

    /**
     * التحقق من حجز الطاولة
     */
    isTableLocked() {
        return this.customerProfile.isTableLocked && this.customerProfile.tableId;
    }

    /**
     * إلغاء حجز الطاولة (للمطور فقط)
     */
    unlockTable() {
        this.customerProfile.tableId = null;
        this.customerProfile.tableNumber = null;
        this.customerProfile.isTableLocked = false;
        this.customerProfile.lockedAt = null;
        
        this.saveCustomerProfile();
        // إعادة تحميل الطاولات
        this.loadTablesFromCache();
    }

    /**
     * تحميل الطاولات من الكاش أولاً
     */
    loadTablesFromCache() {
        // تحقق من localStorage أولاً
        const cachedTables = localStorage.getItem('availableTables');
        if (cachedTables) {
            try {
                const tables = JSON.parse(cachedTables);
                if (tables && tables.length > 0) {
                    this.availableTables = tables;
                    this.populateTableSelect(tables);
                    return true;
                }
            } catch (error) {
            }
        }
        
        // تحقق من متغير الكلاس
        if (this.availableTables.length > 0) {
            this.populateTableSelect(this.availableTables);
            return true;
        }
        
        return false;
    }

    /**
     * ربط مستمعات الأحداث
     */
    attachEventListeners() {
        // إغلاق السلة عند النقر خارجها
        document.addEventListener('click', (e) => {
            const cartModal = document.getElementById('cart-modal');
            if (e.target === cartModal) {
                this.toggleCart();
            }
        });

        // إغلاق السلة بمفتاح Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isCartOpen) {
                this.toggleCart();
            }
        });
    }

    /**
     * التحقق من حالة نظام الطلبات الإلكترونية (عام + خاص بالمطعم)
     */
    async checkOnlineOrderingStatus() {
        try {
            // Check if we're offline
            if (!navigator.onLine) {
                return { enabled: true, message: '' };
            }

            if (!window.database) {
                // Check if Supabase config is available
                if (!window.SUPABASE_CONFIG || !window.SUPABASE_CONFIG.URL || !window.SUPABASE_CONFIG.KEY) {
                    return {
                        enabled: false,
                        message: 'إعدادات قاعدة البيانات غير متوفرة'
                    };
                }
                
                // Initialize database if not available
                const api = new window.SupabaseAPI(window.SUPABASE_CONFIG.URL, window.SUPABASE_CONFIG.KEY);
                const session = { getRestaurantId: () => this.restaurantId };
                window.database = new window.Database(api, session);
            }
            
            // 1. Check global system status first
            const globalStatus = await window.database.getOnlineOrderingStatus();
            if (!globalStatus.enabled) {
                return {
                    enabled: false,
                    message: globalStatus.message || 'نظام الطلبات الإلكترونية معطل على مستوى النظام'
                };
            }
            
            // 2. Check restaurant-specific permissions
            const restaurantSettings = await window.database.api.get('restaurant_settings', `restaurant_id=eq.${this.restaurantId}`);
            if (restaurantSettings && restaurantSettings.length > 0) {
                const settings = restaurantSettings[0];
                
                // If restaurant online ordering is disabled
                if (settings.online_ordering_enabled === false) {
                    const reason = settings.online_ordering_disabled_reason || 'نظام الطلبات الإلكترونية معطل لهذا المطعم';
                    return {
                        enabled: false,
                        message: reason
                    };
                }
            }
            
            // Both global and restaurant checks passed
            return { enabled: true, message: '' };
            
        } catch (error) {
            
            // If it's a network error and we're offline, allow ordering
            if (error.message?.includes('Failed to fetch') || error.message?.includes('ERR_INTERNET_DISCONNECTED')) {
                return { enabled: true, message: '' };
            }
            
            // For other errors, default to enabled
            return { enabled: true, message: '' };
        }
    }

    /**
     * إنشاء مؤشر حالة الاتصال
     */
    createConnectionStatus() {
        if (document.getElementById('connection-status')) return;

        const connectionStatus = document.createElement('div');
        connectionStatus.id = 'connection-status';
        connectionStatus.style.cssText = `
            position: fixed;
            top: 10px;
            left: 10px;
            padding: 8px 12px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: bold;
            z-index: 10000;
            transition: all 0.3s ease;
            display: none;
        `;

        document.body.appendChild(connectionStatus);
        this.updateConnectionStatus();
    }

    /**
     * تحديث مؤشر حالة الاتصال
     */
    updateConnectionStatus() {
        const statusElement = document.getElementById('connection-status');
        if (!statusElement) return;

        if (navigator.onLine) {
            statusElement.style.background = '#22c55e';
            statusElement.style.color = 'white';
            statusElement.textContent = '🌐 متصل';
            statusElement.style.display = 'none';
        } else {
            statusElement.style.background = '#ef4444';
            statusElement.style.color = 'white';
            statusElement.textContent = '🚫 غير متصل';
            statusElement.style.display = 'block';
        }
    }

    /**
     * إخفاء جميع عناصر نظام الطلبات الإلكترونية
     */
    hideOrderingElements() {
        // Hide cart float if exists
        const cartFloat = document.getElementById('cart-float');
        if (cartFloat) {
            cartFloat.style.display = 'none';
        }

        // Hide cart modal if exists
        const cartModal = document.getElementById('cart-modal');
        if (cartModal) {
            cartModal.style.display = 'none';
        }

        // Hide all "add to cart" buttons
        const addButtons = document.querySelectorAll('.add-to-cart-btn, [onclick*="addToCart"], button[onclick*="addToCart"]');
        addButtons.forEach(button => {
            button.style.display = 'none';
        });

        // Hide quantity controls
        const quantityControls = document.querySelectorAll('.quantity-controls, .quantity-selector');
        quantityControls.forEach(control => {
            control.style.display = 'none';
        });

        // Hide price elements that are clickable
        const priceElements = document.querySelectorAll('[onclick*="addToCart"] .price, [onclick*="addToCart"]');
        priceElements.forEach(price => {
            price.style.pointerEvents = 'none';
            price.style.opacity = '0.5';
        });

        // Hide cashier button in dashboard
        const cashierButton = document.getElementById('cashier-btn');
        if (cashierButton) {
            cashierButton.style.display = 'none';
        }

        // Hide cashier links
        const cashierLinks = document.querySelectorAll('a[href*="cashier"], [onclick*="cashier"], .cashier-button');
        cashierLinks.forEach(link => {
            link.style.display = 'none';
        });

        // Hide order modal button
        const orderModalBtn = document.getElementById('order-modal-btn');
        if (orderModalBtn) {
            orderModalBtn.style.display = 'none';
        }

        // Hide any element with 'order' in class or id related to ordering
        const orderElements = document.querySelectorAll('#order-section, .order-section, .order-panel, #order-panel, .order-form, #order-form');
        orderElements.forEach(element => {
            element.style.display = 'none';
        });

        // Hide checkout/payment related elements
        const checkoutElements = document.querySelectorAll('.checkout-btn, #checkout-btn, .payment-section, #payment-section');
        checkoutElements.forEach(element => {
            element.style.display = 'none';
        });

        // Hide "Order Now" and "Call Captain" buttons  
        const orderNowButtons = document.querySelectorAll('.order-now-btn, .product-order-btn, #order-now-btn, [onclick*="orderNow"], [onclick*="openProductOptionsModal"]');
        orderNowButtons.forEach(button => {
            button.setAttribute('data-was-hidden-ordering', 'true');
            button.style.display = 'none';
        });

        // Keep call captain buttons visible when ordering is disabled
        const callCaptainButtons = document.querySelectorAll('.call-captain-btn, #call-captain-btn, [onclick*="callCaptain"]');
        callCaptainButtons.forEach(button => {
            // Don't hide captain buttons - keep them visible for customer service
            button.style.display = '';
        });

        // Hide elements by text content (اطلب الآن only, keep captain buttons)
        const allButtons = document.querySelectorAll('button, a, .btn');
        allButtons.forEach(element => {
            const text = element.textContent?.trim().toLowerCase();
            if (text && (
                text.includes('اطلب الآن') || 
                text.includes('اطلب') || 
                text.includes('order now') ||
                text.includes('طلب')
                // Removed captain-related text filtering to keep captain buttons visible
            )) {
                element.setAttribute('data-was-hidden-ordering', 'true');
                element.style.display = 'none';
            }
        });

        // Disable onclick events related to ordering (but keep captain calls)
        const clickableElements = document.querySelectorAll('[onclick*="order"], [onclick*="cart"], [onclick*="checkout"], [onclick*="payment"]');
        clickableElements.forEach(element => {
            const originalOnclick = element.getAttribute('onclick');
            element.setAttribute('data-original-onclick', originalOnclick);
            element.removeAttribute('onclick');
            element.style.pointerEvents = 'none';
            element.style.opacity = '0.5';
        });
        
        // Keep captain call functionality working
        const captainElements = document.querySelectorAll('[onclick*="captain"], [onclick*="call"]');
        captainElements.forEach(element => {
            // Don't disable captain buttons - keep them fully functional
            element.style.pointerEvents = '';
            element.style.opacity = '';
        });

        // Store disabled state
        localStorage.setItem('orderingDisabled', 'true');

        // إخفاء فوري لأي عناصر قد تكون أُنشِأت ديناميكياً
        setTimeout(() => this.forceHideOrderingElements(), 100);
        setTimeout(() => this.forceHideOrderingElements(), 500);

        // بدء مراقبة العناصر الجديدة
        this.startOrderingElementsObserver();
        
        // التأكد من أن أزرار الكابتن مرئية
        this.ensureCaptainButtonsVisible();
        
        // إعداد فحص دوري للتأكد من بقاء أزرار الكابتن مرئية
        this.captainButtonsInterval = setInterval(() => {
            this.ensureCaptainButtonsVisible();
        }, 2000); // كل 2 ثانية
    }

    /**
     * التأكد من أن أزرار الكابتن مرئية ووظيفية
     */
    ensureCaptainButtonsVisible() {
        const captainButtons = document.querySelectorAll('.call-captain-btn, #call-captain-btn, [onclick*="callCaptain"], [class*="captain"], [id*="captain"]');
        captainButtons.forEach(button => {
            // التأكد من أن الزر مرئي
            button.style.display = '';
            button.style.pointerEvents = '';
            button.style.opacity = '';
            
            // إزالة أي تمييز بأنه تم إخفاؤه
            button.removeAttribute('data-was-hidden-ordering');
            
            // التأكد من أن النص يحتوي على كلمة كابتن
            const text = button.textContent?.trim().toLowerCase();
            if (text && (text.includes('كابتن') || text.includes('captain') || text.includes('call'))) {
                button.style.display = '';
            }
        });
    }

    /**
     * إخفاء قوي للعناصر (للعناصر المنشأة ديناميكياً)
     */
    forceHideOrderingElements() {
        // إخفاء العناصر المرتبطة بالطلب فقط (ليس أزرار الكابتن)
        const orderOnlyElements = document.querySelectorAll(`
            .product-order-btn, .add-to-cart-btn, 
            [onclick*="openProductOptionsModal"], 
            [onclick*="addToCart"], .cart-float, #cart-float, 
            .quantity-controls, .order-section, .checkout-btn
        `);
        
        orderOnlyElements.forEach(element => {
            if (element.style.display !== 'none') {
                element.setAttribute('data-was-hidden-ordering', 'true');
                element.style.display = 'none';
            }
        });
        
        // Keep captain buttons visible and functional
        this.ensureCaptainButtonsVisible();
    }

    /**
     * بدء مراقبة العناصر الجديدة المضافة للصفحة
     */
    startOrderingElementsObserver() {
        if (this.orderingObserver) return; // المراقب يعمل بالفعل

        this.orderingObserver = new MutationObserver((mutations) => {
            let shouldHide = false;
            
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach((node) => {
                        if (node.nodeType === 1) { // Element node
                            // فحص إذا كان العنصر المضاف يحتوي على أزرار طلب (باستثناء أزرار الكابتن)
                            if (node.classList?.contains('product-order-btn') || 
                                node.querySelector?.('.product-order-btn, [onclick*="openProductOptionsModal"]')) {
                                shouldHide = true;
                            }
                        }
                    });
                }
            });
            
            if (shouldHide) {
                setTimeout(() => this.forceHideOrderingElements(), 10);
            }
        });

        // بدء المراقبة
        this.orderingObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    /**
     * إيقاف مراقبة العناصر
     */
    stopOrderingElementsObserver() {
        if (this.orderingObserver) {
            this.orderingObserver.disconnect();
            this.orderingObserver = null;
        }
    }

    /**
     * إظهار جميع عناصر نظام الطلبات الإلكترونية
     */
    showOrderingElements() {
        // Show cart float
        const cartFloat = document.getElementById('cart-float');
        if (cartFloat) {
            cartFloat.style.display = 'block';
        }

        // Show cart modal
        const cartModal = document.getElementById('cart-modal');
        if (cartModal) {
            cartModal.style.display = 'block';
        }

        // Show all "add to cart" buttons
        const addButtons = document.querySelectorAll('.add-to-cart-btn, [onclick*="addToCart"], button[onclick*="addToCart"]');
        addButtons.forEach(button => {
            button.style.display = '';
        });

        // Show quantity controls
        const quantityControls = document.querySelectorAll('.quantity-controls, .quantity-selector');
        quantityControls.forEach(control => {
            control.style.display = '';
        });

        // Restore price elements
        const priceElements = document.querySelectorAll('[onclick*="addToCart"] .price, [onclick*="addToCart"]');
        priceElements.forEach(price => {
            price.style.pointerEvents = '';
            price.style.opacity = '';
        });

        // Show cashier button
        const cashierButton = document.getElementById('cashier-btn');
        if (cashierButton) {
            cashierButton.style.display = '';
        }

        // Show cashier links
        const cashierLinks = document.querySelectorAll('a[href*="cashier"], [onclick*="cashier"], .cashier-button');
        cashierLinks.forEach(link => {
            link.style.display = '';
        });

        // Show order modal button
        const orderModalBtn = document.getElementById('order-modal-btn');
        if (orderModalBtn) {
            orderModalBtn.style.display = '';
        }

        // Show order elements
        const orderElements = document.querySelectorAll('#order-section, .order-section, .order-panel, #order-panel, .order-form, #order-form');
        orderElements.forEach(element => {
            element.style.display = '';
        });

        // Show checkout elements
        const checkoutElements = document.querySelectorAll('.checkout-btn, #checkout-btn, .payment-section, #payment-section');
        checkoutElements.forEach(element => {
            element.style.display = '';
        });

        // Show "Order Now" and "Call Captain" buttons
        const orderNowButtons = document.querySelectorAll('.order-now-btn, .product-order-btn, #order-now-btn, [onclick*="orderNow"], [onclick*="openProductOptionsModal"]');
        orderNowButtons.forEach(button => {
            button.style.display = '';
        });

        const callCaptainButtons = document.querySelectorAll('.call-captain-btn, #call-captain-btn, [onclick*="callCaptain"]');
        callCaptainButtons.forEach(button => {
            button.style.display = '';
        });

        // Restore buttons that were hidden for ordering
        const hiddenOrderButtons = document.querySelectorAll('[data-was-hidden-ordering="true"]');
        hiddenOrderButtons.forEach(element => {
            element.style.display = '';
            element.removeAttribute('data-was-hidden-ordering');
        });

        // Restore onclick events
        const clickableElements = document.querySelectorAll('[data-original-onclick]');
        clickableElements.forEach(element => {
            const originalOnclick = element.getAttribute('data-original-onclick');
            element.setAttribute('onclick', originalOnclick);
            element.removeAttribute('data-original-onclick');
            element.style.pointerEvents = '';
            element.style.opacity = '';
        });

        // Remove disabled state
        localStorage.removeItem('orderingDisabled');

        // إيقاف مراقبة العناصر
        this.stopOrderingElementsObserver();
        
        // إيقاف الفحص الدوري لأزرار الكابتن
        if (this.captainButtonsInterval) {
            clearInterval(this.captainButtonsInterval);
            this.captainButtonsInterval = null;
        }
    }

    /**
     * عرض رسالة تعطيل الطلبات الإلكترونية - تم إلغاؤها
     */
    showOrderingDisabledMessage(message) {
        // لا تظهر أي رسالة عندما يكون النظام غير متاح
    }
}

// تهيئة نظام الطلبات
let orderSystem;

function initOrderSystem() {
    if (!orderSystem) {
        // التأكد من توفر المتطلبات الأساسية
        if (!window.SUPABASE_CONFIG) {
            setTimeout(initOrderSystem, 100);
            return;
        }
        
        try {
            orderSystem = new OrderSystem();
            window.orderSystem = orderSystem;

        } catch (error) {
        }
    }
    return orderSystem;
}

// دالة عامة لإعادة فحص صلاحيات الطلبات الإلكترونية
window.recheckOrderingPermissions = async function() {
    if (window.orderSystem) {
        const orderingStatus = await window.orderSystem.checkOnlineOrderingStatus();
        
        if (!orderingStatus.enabled) {
            window.orderSystem.hideOrderingElements();
            window.orderSystem.showOrderingDisabledMessage(orderingStatus.message);
        } else {
            window.orderSystem.showOrderingElements();
        }
    }
    
    // إعادة فحص في لوحة الإدارة إذا كانت موجودة
    if (window.checkOnlineOrderingPermissions && localStorage.getItem('restaurantId')) {
        await window.checkOnlineOrderingPermissions(localStorage.getItem('restaurantId'));
    }
};

// مستمع لحالة الاتصال بالإنترنت
window.addEventListener('online', () => {
    // تحديث مؤشر الحالة
    if (window.orderSystem) {
        window.orderSystem.updateConnectionStatus();
    }
    
    // إعادة فحص الصلاحيات عند استعادة الاتصال
    setTimeout(async () => {
        if (window.orderSystem) {
            const orderingStatus = await window.orderSystem.checkOnlineOrderingStatus();
            if (!orderingStatus.enabled) {
                window.orderSystem.hideOrderingElements();
                window.orderSystem.showOrderingDisabledMessage(orderingStatus.message);
            }
        }
    }, 1000);
});

window.addEventListener('offline', () => {
    // تحديث مؤشر الحالة
    if (window.orderSystem) {
        window.orderSystem.updateConnectionStatus();
    }
});

// مستمع لإشعارات تغيير صلاحيات الطلبات الإلكترونية
window.addEventListener('storage', (event) => {
    if (event.key === 'permission_change_notification') {
        try {
            const notificationData = JSON.parse(event.newValue);
            const currentRestaurantId = localStorage.getItem('restaurantId');
            
            if (notificationData.type === 'permission_changed' && 
                notificationData.restaurantId === currentRestaurantId) {
                // إعادة فحص الصلاحيات
                setTimeout(async () => {
                    await window.recheckOrderingPermissions();
                }, 500);
            }
        } catch (error) {
        }
    }
});

window.addEventListener('load', () => {
    initOrderSystem();
});

// للاستخدام الفوري
window.addEventListener('DOMContentLoaded', () => {
    initOrderSystem();
});

// تصدير النظام للاستخدام العام
window.OrderSystem = OrderSystem;
window.initOrderSystem = initOrderSystem;

// تهيئة فورية
if (document.readyState === 'loading') {
    // إذا كان المستند لا يزال يتم تحميله
    document.addEventListener('DOMContentLoaded', initOrderSystem);
} else {
    // إذا كان المستند قد تم تحميله بالفعل
    initOrderSystem();
}