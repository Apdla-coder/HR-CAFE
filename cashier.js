        // نظام إدارة الكاشير
        window.CashierSystem = class CashierSystem {
            constructor() {
                this.orders = [];
                this.tables = [];
                this.selectedOrder = null;
                this.selectedTable = null;
                this.currentFilter = 'all';
                this.currentSection = 'tables'; // فقط الطاولات
                this.isLoading = false;
                this.refreshInterval = null;
                this.autoRefreshEnabled = true; // تفعيل التحديث التلقائي للطلبات الفورية
                this.soundEnabled = true;
                this.lastOrderCount = 0;
                this.reminderInterval = null; // فترة التذكير للطلبات المعلقة
                this.notificationsEnabled = true; // إشعارات النظام
                this.lastUpdateTime = null;
                this.isPollingActive = true;
                this.shiftStartTime = new Date();
                this.searchTerm = '';
                this.dateFilter = { from: null, to: null };
                this.realtimeChannel = null;
                // تحسين نظام الأصوات مع أصوات متعددة للأحداث المختلفة
                this.sounds = {
                    newOrder: this.createNotificationSound(800, 0.5, 0.2), // صوت للطلبات الجديدة
                    orderUpdate: this.createNotificationSound(600, 0.3, 0.1), // صوت لتحديث الطلبات
                    orderReady: this.createNotificationSound(400, 0.4, 0.15), // صوت للطلبات الجاهزة
                    alert: this.createNotificationSound(1000, 0.6, 0.3) // صوت للتنبيهات المهمة
                };

                // تم إزالة this.init() - سيتم استدعاؤه يدوياً من نظام المصادقة
            }
            
            // تحديث الساعة في POS
            updateClock() {
                const now = new Date();
                const timeString = now.toLocaleTimeString('ar-EG');
                const timeElement = document.getElementById('current-time');
                if (timeElement) {
                    timeElement.textContent = timeString;
                }
            }
            
            // إنشاء session افتراضي للكاشير (احتياطي فقط)
            createDefaultSession() {
                // فقط في حالة عدم وجود session (نادراً ما يحدث)
                if (window.session) {
                    return; // Session موجود بالفعل من نظام المصادقة
                }
                
                const urlParams = new URLSearchParams(window.location.search);
                const restaurantId = urlParams.get('restaurant_id') || 'demo-restaurant';
                
                window.session = {
                    restaurantId: restaurantId,
                    getRestaurantId() {
                        return this.restaurantId;
                    },
                    setRestaurantId(id) {
                        this.restaurantId = id;
                    },
                    isLoggedIn() {
                        return !!this.restaurantId;
                    },
                    getUserId() {
                        return `cashier-${this.restaurantId}`;
                    },
                    getUserName() {
                        return 'الكاشير';
                    }
                };
                
                console.log('✅ تم إنشاء session احتياطي:', restaurantId);
            }
            
            async init() {
                try {
                    // التحقق من تسجيل الدخول - تم تعطيله للوصول المباشر
                    if (!window.session || !window.session.isLoggedIn()) {
                        console.warn('⚠️ لا يوجد session - سيتم إنشاء session افتراضي');
                        // إنشاء session افتراضي إذا لم يكن موجود
                        this.createDefaultSession();
                    }
                    
                    await this.loadOrders();
                    this.startAutoRefresh();
                    this.startReminderSystem(); // بدء نظام التذكير
                    this.initShift();
                    this.initRealtimeSubscription(); // تفعيل الاشتراك المباشر
                    this.initClock(); // تشغيل الساعة
                    
                    console.log('✅ نظام الكاشير جاهز');
                } catch (error) {
                    console.error('❌ خطأ في تهيئة نظام الكاشير:', error);
                    this.showError('خطأ في تحميل النظام');
                }
            }
            
            // تشغيل ساعة POS
            initClock() {
                this.updateClock(); // تحديث فوري
                // تحديث كل ثانية
                setInterval(() => this.updateClock(), 1000);
                
                // تسجيل اكتمال التحميل
                if (window.startupOptimizer) {
                    window.startupOptimizer.markStage('UI_READY');
                }
            }
            
            async loadOrders() {
                if (this.isLoading || !this.isPollingActive) return;
                
                // تجنب التحديث المتكرر السريع (تحسين الأداء)
                const now = Date.now();
                if (this.lastUpdateTime && (now - this.lastUpdateTime) < 5000) {
                    console.log('⏱️ تجاهل التحديث - تم التحديث مؤخراً (أقل من 5 ثوان)');
                    return;
                }
                
                this.isLoading = true;
                
                try {
                    console.log('🔄 بدء تحميل الطلبات...');
                    
                    // التحقق من توفر window.db
                    if (!window.db) {
                        console.error('❌ window.db غير متاح');
                        this.showError('قاعدة البيانات غير متاحة');
                        return;
                    }
                    
                    // التحقق من توفر window.session
                    if (!window.session) {
                        console.error('❌ window.session غير متاح');
                        this.showError('الجلسة غير متاحة');
                        return;
                    }
                    
                    const restaurantId = window.session.getRestaurantId();
                    console.log('🏪 Cashier restaurant ID:', restaurantId);
                    
                    if (!restaurantId) {
                        console.error('❌ No restaurant ID found in session');
                        this.showError('لا يوجد restaurant ID في الجلسة');
                        return;
                    }
                    
                    console.log('📡 جلب الطلبات من قاعدة البيانات...');
                    const orders = await window.db.getOrders(restaurantId);
                    console.log('📋 تم جلب الطلبات:', orders?.length || 0, 'طلب');
                    
                    // تخزين الطلبات القديمة للمقارنة
                    const oldOrders = [...this.orders];
                    const previousSelectedId = this.selectedOrder?.id;
                    
                    // ترتيب الطلبات حسب الحالة والوقت
                    const sortedOrders = orders.sort((a, b) => {
                        const statusOrder = { pending: 1, preparing: 2, ready: 3, delivered: 4, cancelled: 5 };
                        const statusDiff = statusOrder[a.order_status] - statusOrder[b.order_status];
                        if (statusDiff !== 0) return statusDiff;
                        return new Date(b.created_at) - new Date(a.created_at);
                    });
                    
                    // تحديث الطلبات دائماً في أول تحميل
                    if (this.orders.length === 0 && sortedOrders.length > 0) {
                        this.orders = sortedOrders;
                        this.updateStatusCounters();
                        this.renderOrders();
                        console.log('✅ تم تحميل الطلبات للمرة الأولى');
                        return;
                    }
                    
                    // فحص التغييرات للتحديثات التالية
                    const hasChanges = this.hasOrdersChanged(oldOrders, sortedOrders);
                    
                    if (hasChanges) {
                        // تنظيف البيانات القديمة للأداء
                        this.cleanOldData(sortedOrders);
                        
                        this.orders = sortedOrders;
                        
                        // تحقق من التغييرات التفصيلية
                        this.detectAndHandleChanges(oldOrders, this.orders);
                        
                        this.updateStatusCounters();
                        this.renderOrders();
                        this.checkForNewOrders();
                    } else {
                        // لا توجد تغييرات - فقط عرض مؤشر التحديث الهادئ
                        this.showQuietUpdateIndicator();
                    }
                    
                    // إعادة تحديد الطلب المحدد سابقاً إذا كان موجوداً
                    if (previousSelectedId && this.orders.find(o => o.id === previousSelectedId)) {
                        await this.selectOrder(previousSelectedId);
                    }
                    
                    this.lastUpdateTime = Date.now();
                    
                } catch (error) {
                    console.error('خطأ في تحميل الطلبات:', error);
                    this.showError('فشل في تحميل الطلبات');
                } finally {
                    this.isLoading = false;
                    this.lastUpdateTime = Date.now(); // تحديث وقت آخر تحديث
                }
            }
            
            detectAndHandleChanges(oldOrders, newOrders) {
                const oldOrdersMap = new Map(oldOrders.map(o => [o.id, o]));
                const newOrdersMap = new Map(newOrders.map(o => [o.id, o]));
                
                // طلبات جديدة
                const newOrderIds = [...newOrdersMap.keys()].filter(id => !oldOrdersMap.has(id));
                
                // طلبات محدثة
                const updatedOrders = [];
                for (const [id, newOrder] of newOrdersMap.entries()) {
                    const oldOrder = oldOrdersMap.get(id);
                    if (oldOrder && oldOrder.order_status !== newOrder.order_status) {
                        updatedOrders.push({
                            id,
                            oldStatus: oldOrder.order_status,
                            newStatus: newOrder.order_status,
                            order: newOrder
                        });
                    }
                }
                
                // تشغيل التنبيهات والتحديثات
                if (newOrderIds.length > 0) {
                    this.handleNewOrders(newOrderIds.map(id => newOrdersMap.get(id)));
                }
                
                if (updatedOrders.length > 0) {
                    this.handleOrderUpdates(updatedOrders);
                }
            }
            
            handleNewOrders(newOrders) {
                // تشغيل صوت للطلبات الجديدة
                if (this.soundEnabled) {
                    this.playNotificationSound('newOrder');
                    // إضافة صوت إضافي للطلبات المتعددة
                    if (newOrders.length > 1) {
                        setTimeout(() => this.playNotificationSound('alert'), 500);
                        // صوت ثالث للطلبات المتعددة (أكثر من 3)
                        if (newOrders.length > 3) {
                            setTimeout(() => this.playNotificationSound('alert'), 1000);
                        }
                    }
                }
                
                // إرسال إشعارات النظام
                this.sendSystemNotifications(newOrders);
                
                // إظهار إشعار للطلبات الجديدة
                if (newOrders.length === 1) {
                    this.showSuccess(`📋 طلب جديد: طاولة ${newOrders[0].table_number || 'غير محددة'}`);
                } else {
                    this.showSuccess(`📋 ${newOrders.length} طلبات جديدة`);
                }
            }
            
            handleOrderUpdates(updatedOrders) {
                for (const update of updatedOrders) {
                    // إضافة animation للطلب المحدث
                    this.animateOrderUpdate(update.id);
                    
                    // تشغيل صوت مختلف حسب نوع التحديث
                    if (this.soundEnabled) {
                        if (update.newStatus === 'ready') {
                            this.playNotificationSound('orderReady');
                        } else {
                            this.playNotificationSound('orderUpdate');
                        }
                    }
                    
                    // إشعار تحديث الحالة
                    const statusText = this.getStatusText(update.newStatus);
                    this.showSuccess(`🔄 طلب ${update.order.table_number || update.id.substring(0,8)}: ${statusText}`);
                }
            }
            
            animateOrderUpdate(orderId) {
                setTimeout(() => {
                    const orderElement = document.querySelector(`[data-order-id="${orderId}"]`);
                    if (orderElement) {
                        orderElement.classList.add('order-updated');
                        setTimeout(() => {
                            orderElement.classList.remove('order-updated');
                        }, 2000);
                    }
                }, 100);
            }
            
            updateStatusCounters() {
                const counts = {
                    pending: this.orders.filter(o => o.order_status === 'pending').length,
                    preparing: this.orders.filter(o => o.order_status === 'preparing').length,
                    ready: this.orders.filter(o => o.order_status === 'ready').length
                };
                
                // تحديث العدادات مع animation
                this.updateCounterWithAnimation('pending-count', counts.pending);
                this.updateCounterWithAnimation('preparing-count', counts.preparing);
                this.updateCounterWithAnimation('ready-count', counts.ready);
                
                // إظهار مؤشر التحديث المباشر
                this.showLiveIndicator();
                
                // إضافة تأثير النبض للطلبات الجديدة
                const pendingElement = document.getElementById('pending-count').parentElement;
                if (counts.pending > 0) {
                    pendingElement.classList.add('pulse');
                } else {
                    pendingElement.classList.remove('pulse');
                }
            }
            
            renderOrders() {
                console.log('🎨 عرض الطاولات...');
                
                // عرض الطاولات فقط
                this.renderTableView();
                this.updateClock();
            }
            
            renderOrderView() {
                const container = document.getElementById('orders-list');
                
                if (!container) {
                    console.error('❌ عنصر orders-list غير موجود');
                    return;
                }
                
                const filteredOrders = this.getFilteredOrders();
                console.log('📋 الطلبات المفلترة:', filteredOrders.length);
                
                if (filteredOrders.length === 0) {
                    container.innerHTML = `
                        <div class="loading">
                            <div style="font-size: 48px; margin-bottom: 15px;">📋</div>
                            <h3>لا توجد طلبات</h3>
                            <p>لا توجد طلبات ${this.getFilterName()}</p>
                        </div>
                    `;
                    return;
                }
                
                this.smartUpdateOrders(container, filteredOrders);
            }
            
            renderTableView() {
                const tablesGrid = document.getElementById('tables-grid');
                
                if (!tablesGrid) {
                    console.error('❌ عنصر tables-grid غير موجود');
                    return;
                }
                
                // استخدام requestAnimationFrame لتحسين الأداء
                requestAnimationFrame(() => {
                
                // تجميع الطلبات حسب الطاولة
                const tableGroups = this.groupOrdersByTable();
                
                    if (Object.keys(tableGroups).length === 0) {
                        tablesGrid.innerHTML = `
                            <div class="loading">
                                <div style="font-size: 48px; margin-bottom: 15px;">🪑</div>
                                <h3>لا توجد طاولات نشطة</h3>
                                <p>لا توجد طاولات بها طلبات</p>
                            </div>
                        `;
                        return;
                    }
                    
                    tablesGrid.innerHTML = Object.entries(tableGroups).map(([tableNumber, tableData]) => 
                        this.createTableCard(tableNumber, tableData)
                    ).join('');
                    
                    console.log(`✅ تم عرض ${Object.keys(tableGroups).length} طاولة نشطة`);
                });
            }
            
            smartUpdateOrders(container, filteredOrders) {
                const existingCards = Array.from(container.querySelectorAll('.order-card'));
                const existingOrderIds = existingCards.map(card => card.dataset.orderId);
                const newOrderIds = filteredOrders.map(order => order.id);
                
                // إزالة الطلبات المحذوفة/المخفية
                existingCards.forEach(card => {
                    if (!newOrderIds.includes(card.dataset.orderId)) {
                        card.style.opacity = '0';
                        card.style.transform = 'translateX(-20px)';
                        setTimeout(() => {
                            if (card.parentNode) card.remove();
                        }, 300);
                    }
                });
                
                // تحديث أو إضافة الطلبات
                filteredOrders.forEach((order, index) => {
                    let existingCard = container.querySelector(`[data-order-id="${order.id}"]`);
                    const newCardHTML = this.createOrderCard(order);
                    
                    if (existingCard) {
                        // تحديث الطلب الموجود (إذا تغير)
                        if (existingCard.outerHTML !== newCardHTML) {
                            const tempDiv = document.createElement('div');
                            tempDiv.innerHTML = newCardHTML;
                            const updatedCard = tempDiv.firstElementChild;
                            
                            if (updatedCard) {
                                // إبقاء التحديد إذا كان محدد
                                if (existingCard.classList.contains('selected')) {
                                    updatedCard.classList.add('selected');
                                }
                                
                                existingCard.parentNode.replaceChild(updatedCard, existingCard);
                            }
                        }
                    } else {
                        // إضافة طلب جديد
                        const tempDiv = document.createElement('div');
                        tempDiv.innerHTML = newCardHTML;
                        const orderCard = tempDiv.firstElementChild;
                        
                        // التأكد من وجود العنصر قبل التعامل معه
                        if (!orderCard) {
                            console.warn('Failed to create order card element');
                            return;
                        }
                        
                        // تأثير الظهور للطلبات الجديدة
                        orderCard.style.opacity = '0';
                        orderCard.style.transform = 'translateY(20px)';
                        
                        // إدراج في المكان الصحيح (حسب الترتيب)
                        const nextCard = container.children[index];
                        if (nextCard) {
                            container.insertBefore(orderCard, nextCard);
                        } else {
                            container.appendChild(orderCard);
                        }
                        
                        // تأثير الظهور السلس
                        setTimeout(() => {
                            if (orderCard && orderCard.parentNode) {
                                orderCard.style.transition = 'all 0.3s ease';
                                orderCard.style.opacity = '1';
                                orderCard.style.transform = 'translateY(0)';
                            }
                        }, 50);
                        
                        // إضافة تأثير النبض للطلبات الجديدة
                        if (order.order_status === 'pending') {
                            setTimeout(() => {
                                orderCard.classList.add('new-order');
                                setTimeout(() => {
                                    orderCard.classList.remove('new-order');
                                }, 3000);
                            }, 300);
                        }
                    }
                });
            }
            
            getFilteredOrders() {
                let filtered;
                switch (this.currentFilter) {
                    case 'pending': filtered = this.orders.filter(o => o.order_status === 'pending'); break;
                    case 'preparing': filtered = this.orders.filter(o => o.order_status === 'preparing'); break;
                    case 'ready': filtered = this.orders.filter(o => o.order_status === 'ready'); break;
                    default: filtered = this.orders.filter(o => o.order_status !== 'delivered' && o.order_status !== 'cancelled');
                }
                
                // تطبيق البحث
                if (this.searchTerm) {
                    filtered = filtered.filter(order => {
                        const searchLower = this.searchTerm.toLowerCase();
                        return order.id.toLowerCase().includes(searchLower) ||
                            (order.customer_name && order.customer_name.toLowerCase().includes(searchLower)) ||
                            (order.customer_phone && order.customer_phone.includes(searchLower)) ||
                            (order.table_number && order.table_number.toString().includes(searchLower));
                    });
                }
                
                // تطبيق فلتر التاريخ
                if (this.dateFilter.from || this.dateFilter.to) {
                    filtered = filtered.filter(order => {
                        const orderDate = new Date(order.created_at);
                        const fromDate = this.dateFilter.from ? new Date(this.dateFilter.from) : null;
                        const toDate = this.dateFilter.to ? new Date(this.dateFilter.to + 'T23:59:59') : null;
                        
                        if (fromDate && orderDate < fromDate) return false;
                        if (toDate && orderDate > toDate) return false;
                        return true;
                    });
                }
                
                return filtered;
            }
            
            getFilterName() {
                const names = {
                    all: 'نشطة',
                    pending: 'جديدة',
                    preparing: 'قيد التحضير',
                    ready: 'جاهزة'
                };
                return names[this.currentFilter] || '';
            }
            
            // تجميع الطلبات حسب الطاولة
            groupOrdersByTable() {
                const tableGroups = {};
                
                this.orders.forEach(order => {
                    // فقط الطلبات النشطة (ليست مسلمة أو ملغاة)
                    if (order.order_status === 'delivered' || order.order_status === 'cancelled') {
                        return;
                    }
                    
                    const tableNumber = order.table_number || 'بدون طاولة';
                    
                    if (!tableGroups[tableNumber]) {
                        tableGroups[tableNumber] = {
                            orders: [],
                            totalAmount: 0,
                            orderCount: 0,
                            latestOrder: null,
                            pendingCount: 0,
                            preparingCount: 0,
                            readyCount: 0
                        };
                    }
                    
                    tableGroups[tableNumber].orders.push(order);
                    tableGroups[tableNumber].totalAmount += order.total_amount || 0;
                    tableGroups[tableNumber].orderCount++;
                    
                    // حساب أعداد الحالات
                    if (order.order_status === 'pending') tableGroups[tableNumber].pendingCount++;
                    if (order.order_status === 'preparing') tableGroups[tableNumber].preparingCount++;
                    if (order.order_status === 'ready') tableGroups[tableNumber].readyCount++;
                    
                    // تحديث آخر طلب
                    if (!tableGroups[tableNumber].latestOrder || 
                        new Date(order.created_at) > new Date(tableGroups[tableNumber].latestOrder.created_at)) {
                        tableGroups[tableNumber].latestOrder = order;
                    }
                });
                
                return tableGroups;
            }
            
            // إنشاء كارت الطاولة
            createTableCard(tableNumber, tableData) {
                const latestOrder = tableData.latestOrder;
                const timeAgo = this.getTimeAgo(latestOrder.created_at);
                
                // تحديد أولوية الحالة للعرض
                let priorityStatus = 'ready';
                let statusText = '';
                let statusClass = '';
                
                if (tableData.readyCount > 0) {
                    priorityStatus = 'ready';
                    statusText = `${tableData.readyCount} جاهز`;
                    statusClass = 'status-ready';
                } else if (tableData.preparingCount > 0) {
                    priorityStatus = 'preparing';
                    statusText = `${tableData.preparingCount} قيد التحضير`;
                    statusClass = 'status-preparing';
                } else if (tableData.pendingCount > 0) {
                    priorityStatus = 'pending';
                    statusText = `${tableData.pendingCount} جديد`;
                    statusClass = 'status-pending';
                }
                
                const isSelected = this.selectedTable && this.selectedTable.number === tableNumber;
                
                return `
                    <div class="table-card ${priorityStatus} ${isSelected ? 'selected' : ''}" 
                         data-table-number="${tableNumber}" 
                         onclick="cashierSystem.selectTable('${tableNumber}')">
                        <div class="table-header">
                            <div class="table-number">🪑 طاولة ${tableNumber}</div>
                            <div class="table-status ${statusClass}">${statusText}</div>
                        </div>
                        <div class="table-info">
                            <div class="table-info-row">
                                <span>عدد الطلبات:</span>
                                <span class="table-order-count">${tableData.orderCount} طلب</span>
                            </div>
                            <div class="table-info-row">
                                <span>آخر طلب:</span>
                                <span class="table-time">${timeAgo}</span>
                            </div>
                            <div class="table-info-row">
                                <span>العميل:</span>
                                <span>${latestOrder.customer_name || 'غير محدد'}</span>
                            </div>
                            <div class="table-info-row" style="font-weight: bold; color: #10b981;">
                                <span>الإجمالي:</span>
                                <span>${tableData.totalAmount.toFixed(2)} ج.م</span>
                            </div>
                        </div>
                    </div>
                `;
            }
            
            createOrderCard(order) {
                const timeAgo = this.getTimeAgo(order.created_at);
                const statusClass = `status-${order.order_status}`;
                const isSelected = this.selectedOrder && this.selectedOrder.id === order.id;
                const isNew = order.order_status === 'pending' && 
                    (new Date() - new Date(order.created_at)) < 60000;
                
                return `
                    <div class="order-card ${isSelected ? 'selected' : ''} ${isNew ? 'new-order' : ''}" data-order-id="${order.id}" onclick="cashierSystem.selectOrder('${order.id}')">
                        <div class="order-header">
                            <div class="order-number">طلب #${order.id.slice(-6)}</div>
                            <div class="order-status ${statusClass}">${this.getStatusText(order.order_status)}</div>
                        </div>
                        <div class="order-info">
                            <div>طاولة: ${order.table_number || 'غير محدد'}</div>
                            <div class="order-time">${timeAgo}</div>
                            <div>العميل: ${order.customer_name || 'غير محدد'}</div>
                            <div class="order-total">${order.total_amount.toFixed(2)} ج.م</div>
                        </div>
                        ${order.notes ? `<div style="margin-top: 8px; font-size: 13px; color: #fbbf24;">💬 ${order.notes}</div>` : ''}
                    </div>
                `;
            }
            
            renderOrderCard(order) {
                const timeAgo = this.getTimeAgo(order.created_at);
                const statusClass = `status-${order.order_status}`;
                
                return `
                    <div class="table-order-item" data-order-id="${order.id}">
                        <div class="table-order-header">
                            <div class="table-order-number">طلب #${order.id.slice(-6)}</div>
                            <div class="table-order-status ${statusClass}">${this.getStatusText(order.order_status)}</div>
                        </div>
                        <div class="table-order-info">
                            <div class="table-order-time">${timeAgo}</div>
                            <div class="table-order-amount">${order.total_amount.toFixed(2)} ج.م</div>
                        </div>
                        ${order.notes ? `<div class="table-order-notes">💬 ${order.notes}</div>` : ''}
                        <div class="table-order-actions">
                            <button onclick="cashierSystem.selectOrder('${order.id}')" class="btn-view-order">عرض التفاصيل</button>
                            <button onclick="cashierSystem.updateOrderStatus('${order.id}', '${order.order_status === 'pending' ? 'preparing' : order.order_status === 'preparing' ? 'ready' : 'delivered'}')" class="btn-update-status">
                                ${order.order_status === 'pending' ? 'بدء التحضير' : order.order_status === 'preparing' ? 'جاهز' : 'تم التسليم'}
                            </button>
                        </div>
                    </div>
                `;
            }
            
            async selectOrder(orderId) {
                try {
                    const order = this.orders.find(o => o.id === orderId);
                    if (!order) return;
                    
                    // تحديث الطلب المحدد
                    this.selectedOrder = order;
                    
                    // تحديث التمييز البصري
                    document.querySelectorAll('.order-card').forEach(card => card.classList.remove('selected'));
                    document.querySelector(`[onclick="cashierSystem.selectOrder('${orderId}')"]`).classList.add('selected');
                    
                    // تحميل تفاصيل الطلب
                    await this.loadOrderDetails(orderId);
                    
                } catch (error) {
                    console.error('خطأ في اختيار الطلب:', error);
                }
            }
            
            async loadOrderDetails(orderId) {
                try {
                    const orderWithItems = await window.db.getOrderWithItems(orderId);
                    if (!orderWithItems) return;
                    
                    const detailsPanel = document.getElementById('details-panel');
                    detailsPanel.innerHTML = this.createOrderDetailsHTML(orderWithItems);
                    detailsPanel.classList.add('show'); // للموبايل
                    
                    // إضافة تأثير الظهور
                    detailsPanel.classList.add('slide-in');
                    
                } catch (error) {
                    console.error('خطأ في تحميل تفاصيل الطلب:', error);
                }
            }
            
            createOrderDetailsHTML(order) {
                const timeAgo = this.getTimeAgo(order.created_at);
                const estimatedTime = order.estimated_time || 15;
                
                // حساب إجمالي الطاولة
                const tableOrders = this.orders.filter(o => 
                    o.table_number === order.table_number && 
                    o.order_status !== 'delivered' && 
                    o.order_status !== 'cancelled'
                );
                const tableTotal = tableOrders.reduce((sum, o) => sum + (o.total_amount || 0), 0);
                
                return `
                    <div class="panel-header">
                        <div class="panel-title">تفاصيل الطلب #${order.id.slice(-6)} - طاولة ${order.table_number}</div>
                    </div>
                    <div class="order-details">
                        <div class="detail-section">
                            <div class="detail-title">👤 بيانات العميل</div>
                            <div class="customer-info">
                                <div class="info-row">
                                    <span class="info-label">طاولة:</span>
                                    <span class="info-value">${order.table_number || 'غير محدد'}</span>
                                </div>
                                <div class="info-row">
                                    <span class="info-label">الاسم:</span>
                                    <span class="info-value">${order.customer_name || 'غير محدد'}</span>
                                </div>
                                <div class="info-row">
                                    <span class="info-label">رقم الواتس اب:</span>
                                    <span class="info-value">${order.customer_phone || 'غير محدد'}</span>
                                </div>
                                <div class="info-row">
                                    <span class="info-label">وقت الطلب:</span>
                                    <span class="info-value">${timeAgo}</span>
                                </div>
                                ${order.notes ? `
                                <div class="info-row">
                                    <span class="info-label">الملاحظات:</span>
                                    <span class="info-value">${order.notes}</span>
                                </div>
                                ` : ''}
                            </div>
                        </div>
                        
                        <div class="detail-section">
                            <div class="detail-title">🍽️ الأصناف المطلوبة</div>
                            <ul class="order-items">
                                ${order.items.map(item => `
                                <li class="order-item">
                                    <div class="item-header">
                                        <span class="item-name">${item.product_name_ar || item.product_name || 'منتج'}</span>
                                        <span class="item-quantity">×${item.quantity}</span>
                                    </div>
                                    <div class="item-details">
                                        ${item.selected_size ? `الحجم: ${item.selected_size} • ` : ''}
                                        ${item.selected_flavor ? `النكهة: ${item.selected_flavor} • ` : ''}
                                        <span class="item-price">${item.total_price.toFixed(2)} ج.م</span>
                                    </div>
                                    ${item.special_requests ? `<div style="margin-top: 5px; font-size: 12px; color: #fbbf24;">💬 ${item.special_requests}</div>` : ''}
                                </li>
                                `).join('')}
                            </ul>
                        </div>
                        
                        <div class="detail-section">
                            <div class="detail-title">💰 تفاصيل المبالغ</div>
                            <div class="customer-info">
                                <div class="info-row">
                                    <span>إجمالي هذا الطلب:</span>
                                    <span style="color: #f97316; font-weight: bold;">${order.total_amount.toFixed(2)} ج.م</span>
                                </div>
                                <div class="info-row" style="border-top: 1px dashed #666; padding-top: 8px; margin-top: 8px;">
                                    <span>عدد طلبات الطاولة:</span>
                                    <span style="color: #3b82f6; font-weight: bold;">${tableOrders.length} طلب</span>
                                </div>
                                <div class="info-row" style="font-size: 18px; font-weight: bold; color: #10b981; border-top: 2px solid #10b981; padding-top: 8px; margin-top: 8px;">
                                    <span>إجمالي شيك الطاولة:</span>
                                    <span>${tableTotal.toFixed(2)} ج.م</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="action-buttons">
                        ${this.createActionButtons(order)}
                    </div>
                `;
            }
            
            createActionButtons(order) {
                const status = order.order_status;
                let buttons = '';
                
                if (status === 'pending') {
                    buttons = `
                        <div class="time-input">
                            <span>وقت التحضير:</span>
                            <input type="number" id="estimated-time" value="15" min="5" max="120">
                            <span>دقيقة</span>
                        </div>
                        <button class="action-btn btn-accept" onclick="cashierSystem.updateOrderStatus('${order.id}', 'preparing')">
                            ✅ قبول الطلب
                        </button>
                        <button class="action-btn btn-cancel" onclick="cashierSystem.updateOrderStatus('${order.id}', 'cancelled')">
                            ❌ إلغاء الطلب
                        </button>
                    `;
                } else if (status === 'preparing') {
                    buttons = `
                        <button class="action-btn btn-ready" onclick="cashierSystem.updateOrderStatus('${order.id}', 'ready')">
                            🍽️ الطلب جاهز
                        </button>
                    `;
                } else if (status === 'ready') {
                    buttons = `
                        <button class="action-btn btn-delivered" onclick="cashierSystem.updateOrderStatus('${order.id}', 'delivered')">
                            ✅ تم التسليم
                        </button>
                    `;
                }
                
                // إضافة أزرار الطباعة والاتصال وإقفال الشيك لجميع الحالات
                const commonButtons = `
                    <div class="common-actions">
                        <div class="print-actions-group">
                            <button class="action-btn btn-print primary" onclick="cashierSystem.printInvoice()">
                                🖨️ طباعة
                            </button>
                            <button class="action-btn btn-print-quick" onclick="cashierSystem.quickPrint()" title="طباعة مباشرة">
                                ⚡
                            </button>
                            <button class="action-btn btn-print-preview" onclick="cashierSystem.previewPrint()" title="معاينة ثم طباعة">
                                👁️
                            </button>
                        </div>
                        <button class="action-btn btn-call" onclick="cashierSystem.callCustomer()">
                            📞 الاتصال بالعميل
                        </button>
                        <button class="action-btn btn-close-check" onclick="cashierSystem.closeTableCheck()">
                            🔒 إقفال الشيك
                        </button>
                    </div>
                `;
                
                return buttons + commonButtons;
            }
            
            async updateOrderStatus(orderId, newStatus) {
                try {
                    let estimatedTime = null;
                    
                    if (newStatus === 'preparing') {
                        const timeInput = document.getElementById('estimated-time');
                        estimatedTime = timeInput ? parseInt(timeInput.value) : 15;
                    }
                    
                    const userId = window.session.getUserId();
                    await window.db.updateOrderStatus(orderId, newStatus, userId);
                    
                    if (estimatedTime) {
                        await window.db.updateOrderEstimatedTime(orderId, estimatedTime);
                    }
                    
                    // تحديث الطلب المحلي
                    const orderIndex = this.orders.findIndex(o => o.id === orderId);
                    if (orderIndex > -1) {
                        this.orders[orderIndex].order_status = newStatus;
                        if (estimatedTime) {
                            this.orders[orderIndex].estimated_time = estimatedTime;
                        }
                    }
                    
                    // إعادة تحديث العرض
                    this.updateStatusCounters();
                    this.renderOrders();
                    
                    // إعادة تحديد الطلب إذا كان لا يزال مرئياً
                    if (this.getFilteredOrders().find(o => o.id === orderId)) {
                        await this.selectOrder(orderId);
                    } else {
                        this.clearSelection();
                    }
                    
                    this.showSuccess(`تم تحديث حالة الطلب إلى "${this.getStatusText(newStatus)}"`);
                    
                } catch (error) {
                    console.error('خطأ في تحديث حالة الطلب:', error);
                    this.showError('فشل في تحديث حالة الطلب');
                }
            }
            
            filterOrders(filter) {
                this.currentFilter = filter;
                
                // تحديث أزرار التصفية
                document.querySelectorAll('.filter-tab').forEach(tab => tab.classList.remove('active'));
                event.target.classList.add('active');
                
                this.renderOrders();
                this.clearSelection();
            }
            
            clearSelection() {
                this.selectedOrder = null;
                const detailsPanel = document.getElementById('details-panel');
                detailsPanel.innerHTML = `
                    <div class="no-selection">
                        <div class="no-selection-icon">📋</div>
                        <h3>اختر طلباً لعرض التفاصيل</h3>
                        <p>انقر على أي طلب من القائمة لعرض تفاصيله</p>
                    </div>
                `;
                detailsPanel.classList.remove('show');
            }
            
            async refreshOrders() {
                await this.loadOrders();
                this.showSuccess('تم تحديث الطلبات');
            }
            
            startAutoRefresh() {
                // بدء النظام المحسن للتحديثات الفورية
                this.initializeOptimizedRealtime();
                
                // نظام احتياطي للتحديث التقليدي كل 60 ثانية فقط
                if (this.autoRefreshEnabled) {
                    this.refreshInterval = setInterval(() => {
                        // فقط إذا لم يكن هناك تحميل جاري ولا توجد نافذة منبثقة مفتوحة
                        if (!this.isLoading && !document.querySelector('.notification-popup')) {
                            this.loadOrderCountsOnly(); // جلب العدادات فقط وليس كامل البيانات
                        }
                    }, 60000); // تحسين الأداء: تقليل التحديث إلى كل دقيقة
                }
                
                // إضافة تحديث محسن عند التركيز على النافذة
                let focusTimeout;
                window.addEventListener('focus', () => {
                    clearTimeout(focusTimeout);
                    focusTimeout = setTimeout(() => {
                        if (!this.isLoading) {
                            this.loadOrderCountsOnly(); // جلب العدادات فقط عند التركيز
                        }
                    }, 2000);
                });
                
                // إضافة تحديث محسن عند visibility change
                let visibilityTimeout;
                document.addEventListener('visibilitychange', () => {
                    clearTimeout(visibilityTimeout);
                    if (!document.hidden) {
                        visibilityTimeout = setTimeout(() => {
                            if (!this.isLoading) {
                                this.loadOrderCountsOnly(); // جلب العدادات فقط
                            }
                        }, 3000); // تأخير 3 ثوان لتجنب التحديث المفرط
                    }
                });
            }

            // نظام التحديثات الفورية المحسن
            initializeOptimizedRealtime() {
                console.log('🚀 بدء النظام المحسن للتحديثات الفورية');
                
                // تحقق من وجود OptimizedRealtimeSystem
                if (typeof OptimizedRealtimeSystem !== 'undefined') {
                    this.realtimeSystem = new OptimizedRealtimeSystem();
                    
                    // ربط الأحداث
                    this.realtimeSystem.on('connected', () => {
                        console.log('🟢 اتصال فوري نشط - تحديثات لحظية');
                        this.updateConnectionStatus(true);
                    });
                    
                    this.realtimeSystem.on('dataUpdate', (data) => {
                        console.log('📦 تحديث فوري للبيانات:', data?.length || 0);
                        this.handleRealtimeOrderUpdate(data);
                    });
                    
                    this.realtimeSystem.on('connectionFailed', () => {
                        console.log('❌ فشل الاتصال الفوري، العودة للنظام التقليدي');
                        this.updateConnectionStatus(false);
                    });
                } else {
                    console.warn('⚠️ النظام المحسن غير متاح، استخدام النظام التقليدي');
                }
            }

            // معالجة التحديثات الفورية للطلبات
            handleRealtimeOrderUpdate(updatedOrders) {
                if (!updatedOrders || updatedOrders.length === 0) return;
                
                let hasSignificantChanges = false;
                
                updatedOrders.forEach(updatedOrder => {
                    const existingOrderIndex = this.orders.findIndex(o => o.id === updatedOrder.id);
                    
                    if (existingOrderIndex >= 0) {
                        // تحديث طلب موجود
                        const oldOrder = this.orders[existingOrderIndex];
                        if (oldOrder.order_status !== updatedOrder.order_status) {
                            hasSignificantChanges = true;
                            this.playNotificationSound('orderUpdate');
                        }
                        this.orders[existingOrderIndex] = { ...oldOrder, ...updatedOrder };
                    } else {
                        // طلب جديد
                        hasSignificantChanges = true;
                        this.orders.unshift(updatedOrder);
                        this.playNotificationSound('newOrder');
                        this.showNewOrderNotification(updatedOrder);
                    }
                });
                
                if (hasSignificantChanges) {
                    this.updateStatusCounters();
                    this.renderOrders();
                }
                
                this.lastUpdateTime = Date.now();
            }

            // جلب العدادات فقط لتوفير البيانات
            async loadOrderCountsOnly() {
                if (this.isLoading) return;
                
                try {
                    const restaurantId = window.session.getRestaurantId();
                    if (!restaurantId || !window.db) return;
                    
                    console.log('📊 جلب العدادات فقط...');
                    const counts = await window.db.getOrderCountsByStatus(restaurantId);
                    
                    // تحديث العدادات في الواجهة
                    this.updateStatusCountersWithData(counts);
                    
                } catch (error) {
                    console.error('❌ خطأ في جلب العدادات:', error);
                }
            }

            // تحديث حالة الاتصال في الواجهة
            updateConnectionStatus(isConnected) {
                const statusElement = document.getElementById('connection-status');
                if (statusElement) {
                    statusElement.innerHTML = isConnected 
                        ? '<span style="color: #10b981;">🟢 متصل مباشرة</span>'
                        : '<span style="color: #f59e0b;">🟡 نظام تقليدي</span>';
                }
            }

            // إشعار للطلبات الجديدة
            showNewOrderNotification(order) {
                const notification = document.createElement('div');
                notification.className = 'realtime-notification';
                notification.innerHTML = `
                    <div style="position: fixed; top: 20px; right: 20px; background: linear-gradient(135deg, #10b981, #047857); 
                                color: white; padding: 15px 20px; border-radius: 10px; box-shadow: 0 4px 15px rgba(0,0,0,0.3); 
                                z-index: 5000; animation: slideInRight 0.3s ease;">
                        <h4>🔔 طلب جديد</h4>
                        <p>طاولة ${order.table_number || 'غير محدد'}</p>
                        <p>المبلغ: ${order.total_amount || 0} ج.م</p>
                    </div>
                `;
                
                document.body.appendChild(notification);
                
                setTimeout(() => {
                    notification.remove();
                }, 5000);
            }

            // تحديث العدادات بالبيانات المُرسلة
            updateStatusCountersWithData(counts) {
                document.getElementById('pending-count').textContent = counts.pending || 0;
                document.getElementById('preparing-count').textContent = counts.preparing || 0;
                document.getElementById('ready-count').textContent = counts.ready || 0;
                document.getElementById('total-count').textContent = counts.total || 0;
            }
            
            stopAutoRefresh() {
                this.isPollingActive = false;
                if (this.refreshInterval) {
                    clearInterval(this.refreshInterval);
                    this.refreshInterval = null;
                }
                
                // إيقاف النظام الفوري أيضاً
                if (this.realtimeSystem) {
                    this.realtimeSystem.disconnect();
                    this.realtimeSystem = null;
                }
                
                // إيقاف الاشتراك المباشر
                if (this.realtimeChannel) {
                    this.realtimeChannel.unsubscribe();
                    console.log('🔴 تم إيقاف الاشتراك المباشر');
                }
            }
            
            resumePolling() {
                this.isPollingActive = true;
                if (!this.refreshInterval && this.autoRefreshEnabled) {
                    this.startAutoRefresh();
                }
            }
            
            pausePolling() {
                this.isPollingActive = false;
            }
            
            getStatusText(status) {
                const statusTexts = {
                    pending: 'جديد',
                    preparing: 'جاري التحضير',
                    ready: 'جاهز',
                    delivered: 'تم التسليم',
                    cancelled: 'ملغي'
                };
                return statusTexts[status] || status;
            }
            
            getTimeAgo(timestamp) {
                const now = new Date();
                const time = new Date(timestamp);
                const diffInMinutes = Math.floor((now - time) / 60000);
                
                if (diffInMinutes < 1) return 'الآن';
                if (diffInMinutes < 60) return `${diffInMinutes} د`;
                
                const diffInHours = Math.floor(diffInMinutes / 60);
                if (diffInHours < 24) return `${diffInHours} س`;
                
                return time.toLocaleDateString('ar-EG');
            }
            
            showSuccess(message) {
                this.showNotification(message, '#10b981');
            }
            
            showError(message) {
                this.showNotification(message, '#dc2626');
            }
            
            showWarning(message) {
                this.showNotification(message, '#f59e0b');
            }
            
            showNotification(message, color) {
                const notification = document.createElement('div');
                notification.style.cssText = `
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    background: ${color};
                    color: white;
                    padding: 15px 20px;
                    border-radius: 8px;
                    z-index: 3000;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                    transform: translateX(400px);
                    transition: transform 0.3s ease;
                `;
                notification.textContent = message;
                
                document.body.appendChild(notification);
                
                setTimeout(() => {
                    notification.style.transform = 'translateX(0)';
                }, 100);
                
                setTimeout(() => {
                    notification.style.transform = 'translateX(400px)';
                    setTimeout(() => {
                        document.body.removeChild(notification);
                    }, 300);
                }, 3000);
            }
            
            // ========== الوظائف الجديدة ==========
            
            toggleSound() {
                this.soundEnabled = !this.soundEnabled;
                const toggleBtn = document.getElementById('sound-toggle');
                
                if (this.soundEnabled) {
                    toggleBtn.classList.add('active');
                    toggleBtn.textContent = '🔊 الأصوات';
                    this.showSuccess('تم تفعيل الأصوات');
                    // تشغيل صوت تأكيد التفعيل
                    this.playNotificationSound('orderUpdate');
                } else {
                    toggleBtn.classList.remove('active');
                    toggleBtn.textContent = '🔇 الأصوات';
                    this.showSuccess('تم إيقاف الأصوات');
                }
            }
            
            // اختبار جميع الأصوات
            testSounds() {
                if (!this.soundEnabled) {
                    this.showError('يجب تفعيل الأصوات أولاً');
                    return;
                }
                
                this.showSuccess('🎵 اختبار الأصوات...');
                
                // تشغيل كل صوت بفاصل زمني
                setTimeout(() => {
                    this.playNotificationSound('newOrder');
                    console.log('🔊 صوت الطلب الجديد');
                }, 500);
                
                setTimeout(() => {
                    this.playNotificationSound('orderUpdate');
                    console.log('🔊 صوت تحديث الطلب');
                }, 1500);
                
                setTimeout(() => {
                    this.playNotificationSound('orderReady');
                    console.log('🔊 صوت الطلب الجاهز');
                }, 2500);
                
                setTimeout(() => {
                    this.playNotificationSound('alert');
                    console.log('🔊 صوت التنبيه المهم');
                }, 3500);
                
                setTimeout(() => {
                    this.showSuccess('✅ انتهى اختبار الأصوات');
                }, 4500);
            }
            
            // التحكم في إشعارات النظام
            toggleNotifications() {
                this.notificationsEnabled = !this.notificationsEnabled;
                const toggleBtn = document.getElementById('notifications-toggle');
                
                if (this.notificationsEnabled) {
                    // طلب صلاحيات الإشعارات إذا لم تكن ممنوحة
                    if (window.pwaManager) {
                        window.pwaManager.requestNotificationPermission().then(granted => {
                            if (granted) {
                                toggleBtn.classList.add('active');
                                toggleBtn.textContent = '🔔 إشعارات النظام';
                                this.showSuccess('تم تفعيل إشعارات النظام');
                            } else {
                                this.notificationsEnabled = false;
                                toggleBtn.classList.remove('active');
                                toggleBtn.textContent = '🔕 إشعارات النظام';
                                this.showError('تم رفض صلاحيات الإشعارات');
                            }
                        });
                    } else {
                        toggleBtn.classList.add('active');
                        toggleBtn.textContent = '🔔 إشعارات النظام';
                        this.showSuccess('تم تفعيل إشعارات النظام');
                    }
                } else {
                    toggleBtn.classList.remove('active');
                    toggleBtn.textContent = '🔕 إشعارات النظام';
                    this.showSuccess('تم إيقاف إشعارات النظام');
                    
                    // مسح الإشعارات الموجودة
                    if (window.pwaManager) {
                        window.pwaManager.clearNotifications();
                    }
                }
            }
            
            // إرسال إشعارات النظام للطلبات الجديدة
            sendSystemNotifications(newOrders) {
                // التأكد من تفعيل الإشعارات و وجود PWA Manager
                if (!this.notificationsEnabled || !window.pwaManager) {
                    console.log('⚠️ إشعارات النظام معطلة أو PWA Manager غير متاح');
                    return;
                }
                
                // إرسال إشعار لكل طلب جديد
                newOrders.forEach(order => {
                    const notificationData = {
                        count: 1,
                        tableNumber: order.table_number,
                        orderId: order.id,
                        customerName: order.customer_name,
                        totalAmount: order.total_amount
                    };
                    
                    window.pwaManager.sendNotification(notificationData);
                });
                
                // إرسال إشعار إجمالي للطلبات المتعددة
                if (newOrders.length > 1) {
                    const summaryData = {
                        count: newOrders.length,
                        tableNumber: null,
                        orderId: 'multiple-orders',
                        customerName: null,
                        totalAmount: newOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0)
                    };
                    
                    setTimeout(() => {
                        window.pwaManager.sendNotification(summaryData);
                    }, 1000);
                }
            }
            
            // نظام التذكير للطلبات المعلقة
            startReminderSystem() {
                // فحص كل 60 ثانية للطلبات المعلقة طويلة المدى
                this.reminderInterval = setInterval(() => {
                    if (!this.soundEnabled || !this.autoRefreshEnabled) return;
                    
                    const now = new Date();
                    const pendingOrders = this.orders.filter(o => o.order_status === 'pending');
                    const oldPendingOrders = pendingOrders.filter(order => {
                        const orderTime = new Date(order.created_at);
                        const minutesWaiting = (now - orderTime) / (1000 * 60);
                        return minutesWaiting > 5; // أكثر من 5 دقائق
                    });
                    
                    if (oldPendingOrders.length > 0) {
                        this.playNotificationSound('alert');
                        this.showWarning(`⏰ تذكير: ${oldPendingOrders.length} طلبات معلقة لأكثر من 5 دقائق`);
                        
                        // إضافة تأثير النبض للطلبات المعلقة طويلاً
                        oldPendingOrders.forEach(order => {
                            const orderCard = document.querySelector(`[data-order-id="${order.id}"]`);
                            if (orderCard) {
                                orderCard.style.animation = 'newOrderGlow 2s infinite';
                                setTimeout(() => {
                                    orderCard.style.animation = '';
                                }, 10000);
                            }
                        });
                    }
                }, 60000); // كل دقيقة
            }

            toggleAutoRefresh() {
                this.autoRefreshEnabled = !this.autoRefreshEnabled;
                const toggleBtn = document.getElementById('auto-refresh-toggle');
                
                if (this.autoRefreshEnabled) {
                    // تفعيل التحديث التلقائي مع نفس منطق startAutoRefresh
                    this.refreshInterval = setInterval(() => {
                        if (!this.isLoading && !document.querySelector('.notification-popup')) {
                            this.loadOrders();
                        }
                    }, 10000); // نفس المدة الزمنية المحسنة
                    toggleBtn.classList.add('active');
                    toggleBtn.textContent = '▶️ التحديث التلقائي';
                    this.showSuccess('تم تفعيل التحديث التلقائي');
                } else {
                    // إيقاف التحديث التلقائي
                    if (this.refreshInterval) {
                        clearInterval(this.refreshInterval);
                        this.refreshInterval = null;
                    }
                    // لا نوقف نظام التذكير لأنه مستقل ومهم
                    toggleBtn.classList.remove('active');
                    toggleBtn.textContent = '⏸️ التحديث التلقائي';
                    this.showSuccess('تم إيقاف التحديث التلقائي');
                    this.showWarning('⚠️ نظام التذكير لا يزال نشطاً');
                }
            }
            
            hasOrdersChanged(oldOrders, newOrders) {
                // فحص سريع للعدد
                if (oldOrders.length !== newOrders.length) {
                    return true;
                }
                
                // فحص تفصيلي للطلبات
                for (let i = 0; i < oldOrders.length; i++) {
                    const oldOrder = oldOrders[i];
                    const newOrder = newOrders[i];
                    
                    // مقارنة الحقول المهمة
                    if (oldOrder.id !== newOrder.id ||
                        oldOrder.order_status !== newOrder.order_status ||
                        oldOrder.table_number !== newOrder.table_number ||
                        oldOrder.total_amount !== newOrder.total_amount ||
                        oldOrder.updated_at !== newOrder.updated_at) {
                        return true;
                    }
                }
                
                return false;
            }
            
            showQuietUpdateIndicator() {
                // مؤشر هادئ للتحديث بدون تغييرات مرئية
                const indicator = document.getElementById('liveIndicator');
                if (indicator) {
                    indicator.style.opacity = '0.3';
                    indicator.style.transform = 'scale(0.8)';
                    setTimeout(() => {
                        indicator.style.opacity = '1';
                        indicator.style.transform = 'scale(1)';
                    }, 200);
                }
            }
            
            updateCounterWithAnimation(elementId, newValue) {
                const element = document.getElementById(elementId);
                const currentValue = parseInt(element.textContent) || 0;
                
                if (currentValue !== newValue) {
                    element.textContent = newValue;
                    element.parentElement.classList.add('updated');
                    setTimeout(() => {
                        element.parentElement.classList.remove('updated');
                    }, 1000);
                }
            }
            
            showLiveIndicator() {
                const indicator = document.getElementById('liveIndicator');
                if (indicator) {
                    indicator.style.display = 'flex';
                    
                    // إخفاء المؤشر بعد 3 ثواني
                    setTimeout(() => {
                        indicator.style.display = 'none';
                    }, 3000);
                }
            }
            
            checkForNewOrders() {
                const currentPendingCount = this.orders.filter(o => o.order_status === 'pending').length;
                
                if (currentPendingCount > this.lastOrderCount && this.soundEnabled) {
                    const newOrdersCount = currentPendingCount - this.lastOrderCount;
                    this.playNotificationSound('newOrder');
                    
                    // إضافة صوت إضافي للطلبات المتعددة
                    if (newOrdersCount > 1) {
                        setTimeout(() => this.playNotificationSound('alert'), 600);
                    }
                    
                    this.showOrderNotification(newOrdersCount);
                }
                
                this.lastOrderCount = currentPendingCount;
            }
            
            // إنشاء صوت تنبيه مخصص
            createNotificationSound(frequency, volume = 0.5, duration = 0.2) {
                // إنشاء AudioContext للتحكم الكامل في الصوت
                if (!window.AudioContext && !window.webkitAudioContext) {
                    // إذا لم يكن AudioContext متاحاً، استخدم الصوت الأساسي
                    return new Audio('data:audio/wav;base64,UklGRtIBAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YW4BAAApAP//f/8AAH//AACwAP//AP8A/wD/AP8AAAD//wD/AP8AAAAAAP//AAD//wAAAAAAAAAAAAAAAP8AAP//AAD//');
                }
                
                const audioContext = new (window.AudioContext || window.webkitAudioContext)();
                
                return {
                    play: () => {
                        if (!this.soundEnabled) return Promise.resolve();
                        
                        try {
                            const oscillator = audioContext.createOscillator();
                            const gainNode = audioContext.createGain();
                            
                            oscillator.connect(gainNode);
                            gainNode.connect(audioContext.destination);
                            
                            oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
                            gainNode.gain.setValueAtTime(0, audioContext.currentTime);
                            gainNode.gain.linearRampToValueAtTime(volume, audioContext.currentTime + 0.01);
                            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);
                            
                            oscillator.start(audioContext.currentTime);
                            oscillator.stop(audioContext.currentTime + duration);
                            
                            return Promise.resolve();
                        } catch (error) {
                            console.log('تعذر تشغيل الصوت:', error);
                            return Promise.reject(error);
                        }
                    }
                };
            }
            
            // تشغيل صوت تنبيه حسب نوع الحدث
            playNotificationSound(type = 'newOrder') {
                if (!this.soundEnabled) return;
                
                const sound = this.sounds[type];
                if (sound && sound.play) {
                    sound.play().catch(e => console.log('تعذر تشغيل الصوت:', e));
                }
            }
            
            showOrderNotification(newOrdersCount) {
                const notification = document.createElement('div');
                notification.className = 'new-order-alert';
                
                const plural1 = newOrdersCount > 1 ? 'ات' : '';
                const plural2 = newOrdersCount > 1 ? 'ة' : '';
                
                notification.innerHTML = `
                    <div class="alert-icon">🔔</div>
                    <h3>طلب${plural1} جديد${plural2}!</h3>
                    <p>تم استلام ${newOrdersCount} طلب${plural1} جديد${plural2}</p>
                    <p style="font-size: 14px; opacity: 0.9;">انقر على "موافق" للمتابعة</p>
                    <button class="alert-button" onclick="this.parentElement.remove()">موافق ✅</button>
                `;
                
                document.body.appendChild(notification);
                
                // إزالة تلقائية بعد 8 ثوان
                setTimeout(() => {
                    if (notification.parentElement) {
                        notification.style.opacity = '0';
                        notification.style.transform = 'translate(-50%, -50%) scale(0.8)';
                        setTimeout(() => {
                            notification.remove();
                        }, 300);
                    }
                }, 8000);
                
                // إضافة اهتزاز للشاشة (Browser Vibration API)
                if ('vibrate' in navigator && newOrdersCount > 0) {
                    navigator.vibrate([200, 100, 200, 100, 200]);
                }
            }
            
            initShift() {
                const cashierName = window.session?.getUserName() || 'نظام الكاشير';
                
                // تحديث اسم الكاشير في POS panel
                const cashierElement = document.getElementById('cashier-name');
                if (cashierElement) {
                    cashierElement.textContent = cashierName;
                }
                
                console.log('✅ تم تهيئة معلومات المناوبة');
            }
            

            
            searchOrders() {
                this.searchTerm = document.getElementById('search-input').value;
                this.renderOrders();
            }
            
            filterByDate() {
                this.dateFilter.from = document.getElementById('date-from').value;
                this.dateFilter.to = document.getElementById('date-to').value;
                this.renderOrders();
            }
            
            printReceipt() {
                if (!this.selectedOrder) {
                    alert('يرجى اختيار طلب لطباعة الفاتورة');
                    return;
                }
                alert('سيتم تطوير ميزة طباعة الفاتورة قريباً');
            }
            
            async printInvoice(tableNumber = null, printMode = null) {
                try {
                    // إذا كان المعامل الأول كائن (طلب أو طاولة)، استخرج رقم الطاولة
                    if (tableNumber && typeof tableNumber === 'object') {
                        tableNumber = tableNumber.table_number || tableNumber.number;
                    }

                    // إذا لم يتم تمرير رقم طاولة، اطلب من المستخدم إدخاله
                    if (!tableNumber) {
                        if (this.selectedOrder && this.selectedOrder.table_number) {
                            tableNumber = this.selectedOrder.table_number;
                        } else {
                            tableNumber = prompt('أدخل رقم الطاولة لطباعة فاتورة الشيك:');
                            if (!tableNumber) {
                                return;
                            }
                        }
                    }

                    // التحقق من وجود إعدادات طباعة محفوظة
                    const savedSettingsStr = localStorage.getItem('vooro_print_settings');
                    const settings = savedSettingsStr ? JSON.parse(savedSettingsStr) : {};
                    const defaultPrintMode = settings.defaultMode;
                    
                    // تحديث إعدادات مدير الطباعة
                    if (window.printSettingsManager) {
                        window.printSettingsManager.updateStatus();
                    }

                    // إذا لم يتم تحديد وضع الطباعة ولا يوجد إعداد افتراضي، استخدم الطباعة السايلنت كافتراضي
                    if (!printMode && !defaultPrintMode) {
                        printMode = 'silent'; // الطباعة السايلنت كافتراضي
                    } else {
                        printMode = printMode || defaultPrintMode;
                    }
                    
                    // جلب جميع طلبات الطاولة (غير المسلمة)
                    const tableOrders = this.orders.filter(order => 
                        order.table_number === tableNumber && 
                        order.order_status !== 'delivered' &&
                        order.order_status !== 'cancelled'
                    );
                    
                    if (tableOrders.length === 0) {
                        alert('لا توجد طلبات نشطة على هذه الطاولة');
                        return;
                    }
                    
                    console.log('🖨️ طلبات الطاولة:', tableOrders);
                    
                    // استخدام الطلبات مع العناصر المحملة مسبقاً
                    const ordersWithItems = tableOrders.filter(order => order.items && order.items.length > 0);
                    
                    // جلب معلومات المطعم من أول طلب
                    const restaurantId = tableOrders[0]?.restaurant_id || (window.session?.getRestaurantId && window.session.getRestaurantId());
                    const restaurantSettings = await window.db.getSettings(restaurantId);
                    console.log('🏪 معلومات المطعم:', restaurantSettings);
                    
                    const restaurantInfo = restaurantSettings?.[0] || {};
                    
                    // حساب الإجمالي الكلي للطاولة
                    let totalTableAmount = 0;
                    const allTableItems = [];
                    
                    // تجميع جميع العناصر من جميع الطلبات
                    tableOrders.forEach(order => {
                        totalTableAmount += order.total_amount || 0;
                        if (order.items && order.items.length > 0) {
                            allTableItems.push(...order.items.map(item => ({
                                ...item,
                                order_id: order.id,
                                order_time: order.created_at
                            })));
                        }
                    });
                    
                    // معلومات العميل من أحدث طلب
                    const latestOrder = tableOrders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                    
                    console.log('📊 إجمالي العناصر:', allTableItems.length);
                    console.log('📊 إجمالي المبلغ:', totalTableAmount);
                    
                    // التحقق من وجود بيانات
                    if (allTableItems.length === 0) {
                        this.showError('لا توجد عناصر للطباعة في طلبات هذه الطاولة');
                        return;
                    }
                    
                    // توليد رابط QR Code
                    const qrData = restaurantInfo.website || window.location.origin;
                    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrData)}`;

                    // تجهيز محتوى الفاتورة بناءً على الإعدادات
                    const invoice = `
                        <div style="direction: rtl; text-align: center; width: ${settings.printSize === 'receipt' ? '58mm' : settings.printSize === 'receipt-large' ? '80mm' : '100%'}; margin: 0 auto;">
                            ${(settings.showLogo !== false && restaurantInfo.logo_url) ? `<img src="${restaurantInfo.logo_url}" style="max-width: 150px; margin-bottom: 10px;">` : ''}
                            <h1>${restaurantInfo.restaurant_name_ar || restaurantInfo.restaurant_name_en || 'مطعم'}</h1>
                            ${restaurantInfo.restaurant_name_en ? `<h2>${restaurantInfo.restaurant_name_en}</h2>` : ''}
                            ${restaurantInfo.address ? `<p>${restaurantInfo.address}</p>` : ''}
                            ${restaurantInfo.phone ? `<p>هاتف: ${restaurantInfo.phone}</p>` : ''}
                            
                            <hr>
                            <h2>فاتورة طاولة ${tableNumber}</h2>
                            <p>التاريخ والوقت: ${new Date().toLocaleString('ar-EG')}</p>
                            ${latestOrder?.customer_name ? `<p>اسم العميل: ${latestOrder.customer_name}</p>` : ''}
                            <hr>
                            
                            <h3>تفاصيل الطلب:</h3>
                            <table style="width: 100%; border-collapse: collapse; direction: rtl;">
                                <thead>
                                    <tr style="border-bottom: 2px solid #000;">
                                        <th style="text-align: right; padding: 8px;">#</th>
                                        <th style="text-align: right; padding: 8px;">الصنف</th>
                                        <th style="text-align: center; padding: 8px;">الكمية</th>
                                        <th style="text-align: left; padding: 8px;">السعر</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${allTableItems.map((item, index) => `
                                        <tr style="border-bottom: 1px solid #ccc;">
                                            <td style="text-align: right; padding: 8px;">${index + 1}</td>
                                            <td style="text-align: right; padding: 8px;">${item.product_name_ar || item.product_name || 'منتج'}</td>
                                            <td style="text-align: center; padding: 8px;">${item.quantity}</td>
                                            <td style="text-align: left; padding: 8px;">${item.total_price?.toFixed(2) || '0.00'} ج.م</td>
                                        </tr>
                                    `).join('') || '<tr><td colspan="4" style="text-align: center; padding: 20px;">لا توجد عناصر</td></tr>'}
                                </tbody>
                            </table>
                            
                            <hr>
                            <h2 style="font-size: 24px;">الإجمالي: ${totalTableAmount.toFixed(2)} ج.م</h2>
                            
                            ${(settings.showQR !== false) ? `<div style="margin: 20px 0; display: flex; justify-content: center;"><img src="${qrUrl}" width="150" height="150" alt="QR Code"></div>` : ''}

                            <hr>
                            ${(settings.showFooter !== false) ? `
                                <p>شكراً لزيارتكم - Thank you for visiting us</p>
                                <p>عبدالله هاني</p>
                                <p>ت. 01220200747 - Tel. 01220200747</p>
                                <p>جميع الحقوق محفوظة © All Rights Reserved</p>
                            ` : ''}
                        </div>
                    `;
                    
                    // تطبيق وضع الطباعة المختار
                    await this.executePrintMode(invoice, tableNumber, restaurantInfo, printMode, settings);
                    
                } catch (error) {
                    console.error('❌ خطأ في طباعة الفاتورة:', error);
                    alert('حدث خطأ أثناء طباعة الفاتورة');
                }
            }

            // عرض مودال خيارات الطباعة
            async showPrintOptionsModal() {
                return new Promise((resolve) => {
                    const modal = document.createElement('div');
                    modal.className = 'modal-overlay';
                    modal.innerHTML = `
                        <div class="modal-content print-options-modal">
                            <h3>🖨️ خيارات الطباعة</h3>
                            <div class="print-options">
                                <button class="print-option" data-mode="silent">
                                    ⚡ طباعة سايلنت
                                    <small>طباعة فورية بدون حوار (كايوسك مود)</small>
                                </button>
                                
                                <button class="print-option" data-mode="direct">
                                    🖨️ طباعة مباشرة
                                    <small>طباعة فورية مع حوار الطباعة</small>
                                </button>
                                
                                <button class="print-option" data-mode="preview">
                                    👁️ معاينة ثم طباعة
                                    <small>عرض الفاتورة قبل الطباعة</small>
                                </button>
                                
                                <button class="print-option" data-mode="download">
                                    💾 حفظ كـ PDF
                                    <small>تحميل الفاتورة كملف PDF</small>
                                </button>
                                
                                <button class="print-option" data-mode="share">
                                    📤 مشاركة
                                    <small>مشاركة الفاتورة عبر واتساب أو الإيميل</small>
                                </button>
                            </div>
                            
                            <div class="modal-settings">
                                <label class="checkbox-label">
                                    <input type="checkbox" id="save-as-default">
                                    <span>حفظ كخيار افتراضي</span>
                                </label>
                            </div>
                            
                            <div class="modal-actions">
                                <button class="btn btn-cancel" id="cancel-print">إلغاء</button>
                            </div>
                        </div>
                    `;

                    document.body.appendChild(modal);

                    // إضافة الأحداث
                    const printOptions = modal.querySelectorAll('.print-option');
                    printOptions.forEach(option => {
                        option.addEventListener('click', () => {
                            const mode = option.getAttribute('data-mode');
                            const saveDefault = modal.querySelector('#save-as-default').checked;
                            
                            if (saveDefault) {
                                localStorage.setItem('vooro_print_settings', JSON.stringify({
                                    defaultMode: mode,
                                    autoUseDefault: true
                                }));
                                this.showSuccess('✅ تم حفظ إعدادات الطباعة');
                            }
                            
                            document.body.removeChild(modal);
                            resolve(mode);
                        });
                    });

                    modal.querySelector('#cancel-print').addEventListener('click', () => {
                        document.body.removeChild(modal);
                        resolve(null);
                    });

                    // إغلاق المودال بالنقر خارجه
                    modal.addEventListener('click', (e) => {
                        if (e.target === modal) {
                            document.body.removeChild(modal);
                            resolve(null);
                        }
                    });
                });
            }

            // تنفيذ وضع الطباعة المختار
            async executePrintMode(invoice, tableNumber, restaurantInfo, mode, settings = {}) {
                const copies = settings.printCopies || 1;
                
                for (let i = 0; i < copies; i++) {
                    switch (mode) {
                        case 'silent':
                            try {
                                await this.printSilent(invoice, tableNumber, restaurantInfo);
                            } catch (error) {
                                console.warn('فشلت الطباعة السايلنت، التبديل للطباعة العادية:', error);
                                await this.printDirect(invoice, tableNumber, restaurantInfo);
                            }
                            break;
                        case 'direct':
                            await this.printDirect(invoice, tableNumber, restaurantInfo);
                            break;
                        case 'preview':
                            if (i === 0) { // المعاينة لمرة واحدة فقط
                                await this.printWithPreview(invoice, tableNumber, restaurantInfo);
                            } else {
                                await this.printDirect(invoice, tableNumber, restaurantInfo);
                            }
                            break;
                        case 'download':
                            if (i === 0) { // التحميل لمرة واحدة فقط
                                await this.downloadAsPDF(invoice, tableNumber, restaurantInfo);
                            }
                            break;
                        case 'share':
                            if (i === 0) { // المشاركة لمرة واحدة فقط
                                await this.shareInvoice(invoice, tableNumber, restaurantInfo);
                            }
                            break;
                        default:
                            await this.printDirect(invoice, tableNumber, restaurantInfo);
                    }
                    
                    // تأخير بسيط بين النسخ لتجنب حظر النوافذ المنبثقة
                    if (i < copies - 1) {
                        await new Promise(resolve => setTimeout(resolve, 500));
                    }
                }
            }

            // طباعة سايلنت بدون حوار (كايوسك مود)
            async printSilent(invoice, tableNumber, restaurantInfo) {
                try {
                    // إنشاء iframe مخفي للطباعة
                    const iframe = document.createElement('iframe');
                    iframe.style.position = 'absolute';
                    iframe.style.top = '-9999px';
                    iframe.style.left = '-9999px';
                    iframe.style.width = '0';
                    iframe.style.height = '0';
                    iframe.style.border = 'none';
                    
                    document.body.appendChild(iframe);
                    
                    // كتابة محتوى الفاتورة في الـ iframe
                    const doc = iframe.contentDocument || iframe.contentWindow.document;
                    doc.write(`
                        <html>
                            <head>
                                <title>شيك طاولة ${tableNumber} - ${restaurantInfo.restaurant_name_ar || 'مطعم'}</title>
                                <style>
                                    body { 
                                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
                                        margin: 15px; 
                                        background: white;
                                        color: #333;
                                        line-height: 1.4;
                                    }
                                    @media print { 
                                        body { 
                                            margin: 5px; 
                                            background: white;
                                            -webkit-print-color-adjust: exact;
                                            print-color-adjust: exact;
                                        }
                                        * {
                                            background: transparent !important;
                                        }
                                    }
                                </style>
                            </head>
                            <body>
                                ${invoice}
                            </body>
                        </html>
                    `);
                    doc.close();
                    
                    // انتظار تحميل المحتوى ثم الطباعة
                    iframe.onload = () => {
                        iframe.contentWindow.focus();
                        iframe.contentWindow.print();
                        
                        // إزالة الـ iframe بعد الطباعة
                        setTimeout(() => {
                            document.body.removeChild(iframe);
                        }, 1000);
                    };
                    
                    return true;
                } catch (error) {
                    console.error('خطأ في الطباعة السايلنت:', error);
                    throw new Error('فشلت الطباعة السايلنت. سيتم استخدام الطريقة التقليدية.');
                }
            }

            // طباعة مباشرة (الطريقة الحالية)
            async printDirect(invoice, tableNumber, restaurantInfo) {
                const printWindow = window.open('', '_blank');
                
                // التحقق من عدم حظر النافذة المنبثقة
                if (!printWindow) {
                    throw new Error('تم حظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع في إعدادات المتصفح.');
                }
                
                printWindow.document.write(`
                    <html>
                        <head>
                            <title>شيك طاولة ${tableNumber} - ${restaurantInfo.restaurant_name_ar || 'مطعم'}</title>
                            <style>
                                body { 
                                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
                                    margin: 15px; 
                                    background: white;
                                    color: #333;
                                    line-height: 1.4;
                                }
                                @media print { 
                                    body { 
                                        margin: 5px; 
                                        background: white;
                                        -webkit-print-color-adjust: exact;
                                        print-color-adjust: exact;
                                    }
                                    * {
                                        background: transparent !important;
                                    }
                                }
                            </style>
                        </head>
                        <body>
                            ${invoice}
                            <script>
                                window.onload = function() {
                                    window.print();
                                    window.onafterprint = function() {
                                        window.close();
                                    }
                                }
                            </script>
                        </body>
                    </html>
                `);
                printWindow.document.close();
            }

            // طباعة مع معاينة
            async printWithPreview(invoice, tableNumber, restaurantInfo) {
                const printWindow = window.open('', '_blank');
                
                // التحقق من عدم حظر النافذة المنبثقة
                if (!printWindow) {
                    throw new Error('تم حظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع في إعدادات المتصفح.');
                }
                
                printWindow.document.write(`
                    <html>
                        <head>
                            <title>معاينة شيك طاولة ${tableNumber}</title>
                            <style>
                                body { 
                                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
                                    margin: 20px; 
                                    background: #f5f5f5;
                                    color: #333;
                                }
                                .preview-container {
                                    background: white;
                                    padding: 20px;
                                    border-radius: 8px;
                                    box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                                    max-width: 600px;
                                    margin: 0 auto;
                                }
                                .print-button {
                                    position: fixed;
                                    top: 20px;
                                    right: 20px;
                                    background: #007bff;
                                    color: white;
                                    border: none;
                                    padding: 10px 20px;
                                    border-radius: 5px;
                                    cursor: pointer;
                                    font-size: 16px;
                                    z-index: 1000;
                                }
                                .print-button:hover {
                                    background: #0056b3;
                                }
                                @media print {
                                    .print-button { display: none; }
                                    body { background: white; margin: 0; }
                                    .preview-container {
                                        box-shadow: none;
                                        margin: 0;
                                        padding: 10px;
                                    }
                                }
                            </style>
                        </head>
                        <body>
                            <button class="print-button" onclick="window.print()">🖨️ طباعة</button>
                            <div class="preview-container">
                                ${invoice}
                            </div>
                        </body>
                    </html>
                `);
                printWindow.document.close();
            }

            // تحميل كـ PDF (تطبيق بسيط)
            async downloadAsPDF(invoice, tableNumber, restaurantInfo) {
                // إنشاء صفحة مؤقتة للطباعة كـ PDF
                const printWindow = window.open('', '_blank');
                printWindow.document.write(`
                    <html>
                        <head>
                            <title>فاتورة طاولة ${tableNumber}</title>
                            <style>
                                body { 
                                    font-family: Arial, sans-serif; 
                                    margin: 20px; 
                                    background: white;
                                    color: #333;
                                }
                                .download-info {
                                    text-align: center;
                                    background: #e7f3ff;
                                    padding: 15px;
                                    border-radius: 8px;
                                    margin-bottom: 20px;
                                }
                                @media print {
                                    .download-info { display: none; }
                                    body { margin: 10px; }
                                }
                            </style>
                        </head>
                        <body>
                            <div class="download-info">
                                <h3>💡 لحفظ كـ PDF</h3>
                                <p>اضغط Ctrl+P (أو Cmd+P على Mac) ثم اختر "حفظ كـ PDF" من خيارات الطباعة</p>
                            </div>
                            ${invoice}
                        </body>
                    </html>
                `);
                printWindow.document.close();
            }

            // مشاركة الفاتورة
            async shareInvoice(invoice, tableNumber, restaurantInfo) {
                const shareText = `فاتورة طاولة ${tableNumber} - ${restaurantInfo.restaurant_name_ar || 'مطعم'}`;
                
                if (navigator.share) {
                    try {
                        await navigator.share({
                            title: shareText,
                            text: `فاتورة طاولة رقم ${tableNumber}`,
                            url: window.location.href
                        });
                    } catch (error) {
                        console.log('مشاركة ملغية');
                    }
                } else {
                    // fallback: نسخ رابط أو فتح نافذة مشاركة
                    const modal = document.createElement('div');
                    modal.className = 'modal-overlay';
                    modal.innerHTML = `
                        <div class="modal-content">
                            <h3>📤 مشاركة الفاتورة</h3>
                            <div class="share-options">
                                <button class="btn share-btn" onclick="this.copyInvoiceText()">
                                    📋 نسخ النص
                                </button>
                                <button class="btn share-btn" onclick="this.shareWhatsApp()">
                                    📱 واتساب
                                </button>
                                <button class="btn share-btn" onclick="this.shareEmail()">
                                    ✉️ البريد الإلكتروني
                                </button>
                            </div>
                            <button class="btn btn-cancel" onclick="document.body.removeChild(this.parentElement.parentElement)">
                                إغلاق
                            </button>
                        </div>
                    `;
                    document.body.appendChild(modal);
                    
                    // إضافة وظائف المشاركة
                    window.copyInvoiceText = () => {
                        navigator.clipboard.writeText(shareText);
                        this.showSuccess('تم نسخ النص');
                        document.body.removeChild(modal);
                    };
                    
                    window.shareWhatsApp = () => {
                        const url = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
                        window.open(url, '_blank');
                        document.body.removeChild(modal);
                    };
                    
                    window.shareEmail = () => {
                        const url = `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareText)}`;
                        window.open(url);
                        document.body.removeChild(modal);
                    };
                }
            }

            // دوال الطباعة السريعة
            async quickPrint() {
                if (!this.selectedOrder) {
                    alert('يرجى اختيار طلب أولاً');
                    return;
                }
                await this.printInvoice(this.selectedOrder.table_number, 'direct');
            }

            async previewPrint() {
                if (!this.selectedOrder) {
                    alert('يرجى اختيار طلب أولاً');
                    return;
                }
                await this.printInvoice(this.selectedOrder.table_number, 'preview');
            }

            // إعادة تعيين إعدادات الطباعة
            resetPrintSettings() {
                localStorage.removeItem('vooro_print_settings');
                this.showSuccess('تم إعادة تعيين إعدادات الطباعة');
            }
            
            callCustomer() {
                if (!this.selectedOrder) {
                    alert('يرجى اختيار طلب للاتصال بالعميل');
                    return;
                }
                const phone = this.selectedOrder.customer_phone;
                if (phone) {
                    window.open(`tel:${phone}`, '_self');
                } else {
                    alert('لا يوجد رقم هاتف متاح لهذا الطلب');
                }
            }

            // طباعة شيك طاولة مستقل (بدون الحاجة لاختيار طلب)
            async printTableBill() {
                // استخدام الطاولة المحددة إن وجدت
                if (this.selectedTable && this.selectedTable.number) {
                    await this.printInvoice(this.selectedTable.number);
                } else {
                    // إذا لم يتم تحديد طاولة، اطلب من المستخدم إدخال رقم الطاولة
                    const tableNumber = prompt('أدخل رقم الطاولة لطباعة فاتورة الشيك:');
                    if (!tableNumber || tableNumber.trim() === '') {
                        return;
                    }
                    
                    await this.printInvoice(tableNumber.trim());
                }
            }

            // إقفال شيك طاولة مستقل (بدون الحاجة لاختيار طلب)
            async closeTableBill(tableNumber = null) {
                // استخدام رقم الطاولة الممرر أو الطاولة المحددة
                if (!tableNumber) {
                    if (this.selectedTable && this.selectedTable.number) {
                        tableNumber = this.selectedTable.number;
                    } else {
                        // إذا لم يتم تحديد طاولة، اطلب من المستخدم إدخال رقم الطاولة
                        tableNumber = prompt('أدخل رقم الطاولة لإقفال الشيك:');
                        if (!tableNumber || tableNumber.trim() === '') {
                            return;
                        }
                        tableNumber = tableNumber.trim();
                    }
                }
                
                await this.closeTableCheck(tableNumber);
            }

            // إرسال شيك طاولة عبر الواتساب من POS
            async sendWhatsAppFromPOS() {
                // استخدام الطاولة المحددة إن وجدت
                if (this.selectedTable && this.selectedTable.number) {
                    await this.sendWhatsAppBill(this.selectedTable.number);
                } else {
                    // إذا لم يتم تحديد طاولة، اطلب من المستخدم إدخال رقم الطاولة
                    const tableNumber = prompt('أدخل رقم الطاولة لإرسال الشيك عبر الواتساب:');
                    if (!tableNumber || tableNumber.trim() === '') {
                        return;
                    }
                    
                    await this.sendWhatsAppBill(tableNumber.trim());
                }
            }

            // إقفال شيك الطاولة (تحويل جميع طلبات الطاولة إلى "مُسلم")
            async closeTableCheck(tableNumber = null) {
                // إذا لم يتم تمرير رقم طاولة، اطلب من المستخدم إدخاله
                if (!tableNumber) {
                    if (this.selectedOrder && this.selectedOrder.table_number) {
                        tableNumber = this.selectedOrder.table_number;
                    } else {
                        tableNumber = prompt('أدخل رقم الطاولة لإقفال الشيك:');
                        if (!tableNumber || tableNumber.trim() === '') {
                            return;
                        }
                        tableNumber = tableNumber.trim();
                    }
                }
                
                // جلب جميع طلبات الطاولة النشطة
                const tableOrders = this.orders.filter(order => 
                    order.table_number === tableNumber && 
                    order.order_status !== 'delivered' &&
                    order.order_status !== 'cancelled'
                );
                
                if (tableOrders.length === 0) {
                    alert('لا توجد طلبات نشطة على هذه الطاولة');
                    return;
                }
                
                // حساب المبلغ الإجمالي
                const totalAmount = tableOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
                
                const confirmed = confirm(
                    `هل أنت متأكد من إقفال شيك طاولة ${tableNumber}؟\n\n` +
                    `عدد الطلبات: ${tableOrders.length}\n` +
                    `المبلغ الإجمالي: ${totalAmount.toFixed(2)} ج.م\n\n` +
                    `سيتم تحويل جميع الطلبات إلى حالة "مُسلم"`
                );
                
                if (!confirmed) return;
                
                try {
                    this.showSuccess('🔄 جاري إقفال الشيك...');
                    
                    // تحديث حالة جميع الطلبات إلى "مُسلم"
                    for (const order of tableOrders) {
                        await this.updateOrderStatus(order.id, 'delivered');
                    }
                    
                    // تشغيل صوت النجاح
                    if (this.soundEnabled) {
                        this.playNotificationSound('orderReady');
                    }
                    
                    // إشعار النجاح
                    this.showSuccess(`✅ تم إقفال شيك طاولة ${tableNumber} بنجاح`);
                    
                    // مسح التحديد
                    this.clearSelection();
                    
                    // إعادة تحميل الطلبات
                    setTimeout(() => {
                        this.loadOrders();
                    }, 1000);
                    
                    console.log(`✅ تم إقفال شيك طاولة ${tableNumber} - ${tableOrders.length} طلبات`);
                    
                } catch (error) {
                    console.error('❌ خطأ في إقفال الشيك:', error);
                    this.showError('فشل في إقفال الشيك');
                }
            }
            

            

            


            
            backupData() {
                try {
                    const data = {
                        orders: this.orders,
                        timestamp: new Date().toISOString(),
                        restaurant_id: window.session?.getRestaurantId()
                    };
                    
                    const jsonData = JSON.stringify(data, null, 2);
                    const blob = new Blob([jsonData], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `backup-${new Date().toISOString().split('T')[0]}.json`;
                    link.click();
                    
                    URL.revokeObjectURL(url);
                    this.showSuccess('تم إنشاء النسخة الاحتياطية بنجاح');
                } catch (error) {
                    this.showError('فشل في إنشاء النسخة الاحتياطية');
                    console.error(error);
                }
            }
            
            restoreData() {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.json';
                
                input.onchange = (event) => {
                    const file = event.target.files[0];
                    if (!file) return;
                    
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        try {
                            const data = JSON.parse(e.target.result);
                            
                            if (data.orders && Array.isArray(data.orders)) {
                                if (confirm('هل أنت متأكد من استعادة البيانات؟ سيتم استبدال البيانات الحالية.')) {
                                    this.orders = data.orders;
                                    this.renderOrders();
                                    this.updateStatusCounters();
                                    this.calculateAnalytics();
                                    this.showSuccess('تم استعادة البيانات بنجاح');
                                }
                            } else {
                                this.showError('ملف النسخة الاحتياطية غير صحيح');
                            }
                        } catch (error) {
                            this.showError('فشل في قراءة ملف النسخة الاحتياطية');
                            console.error(error);
                        }
                    };
                    reader.readAsText(file);
                };
                
                input.click();
            }
            
            // تفعيل الاشتراك المباشر في الطلبات
            initRealtimeSubscription() {
                try {
                    console.log('🔄 تهيئة الاشتراك المباشر للطلبات...');
                    
                    // التحقق من توفر Supabase client
                    if (!window.supabaseClient) {
                        console.warn('⚠️ Supabase client غير متاح - استخدام التحديث التلقائي فقط');
                        return;
                    }
                    
                    const restaurantId = window.session.getRestaurantId();
                    if (!restaurantId) {
                        console.warn('⚠️ لا يوجد restaurant ID للاشتراك المباشر');
                        return;
                    }
                    
                    // الاشتراك في جدول الطلبات
                    this.realtimeChannel = window.supabaseClient
                        .channel(`orders_${restaurantId}`)
                        .on(
                            'postgres_changes',
                            {
                                event: '*',
                                schema: 'public',
                                table: 'orders',
                                filter: `restaurant_id=eq.${restaurantId}`
                            },
                            (payload) => {
                                console.log('📡 تحديث فوري للطلبات:', payload);
                                this.handleRealtimeUpdate(payload);
                            }
                        )
                        .subscribe((status) => {
                            console.log('📡 حالة الاشتراك المباشر:', status);
                            if (status === 'SUBSCRIBED') {
                                console.log('✅ تم تفعيل الاشتراك المباشر للطلبات');
                                this.showSuccess('🔴 الاستعلام الفوري مُفعل');
                            }
                        });
                        
                    console.log('✅ تم تهيئة الاشتراك المباشر');
                } catch (error) {
                    console.error('❌ خطأ في تهيئة الاشتراك المباشر:', error);
                }
            }
            
            // معالجة التحديثات المباشرة
            handleRealtimeUpdate(payload) {
                const { eventType, new: newRecord, old: oldRecord } = payload;
                
                console.log('🔥 تحديث فوري:', eventType, newRecord);
                
                switch (eventType) {
                    case 'INSERT':
                        // طلب جديد
                        console.log('🆕 طلب جديد فوري:', newRecord);
                        this.loadOrders(); // إعادة تحميل الطلبات فوراً
                        break;
                        
                    case 'UPDATE':
                        // تحديث طلب موجود
                        console.log('🔄 تحديث طلب فوري:', newRecord);
                        this.loadOrders(); // إعادة تحميل الطلبات فوراً
                        break;
                        
                    case 'DELETE':
                        // حذف طلب
                        console.log('🗑️ حذف طلب فوري:', oldRecord);
                        this.loadOrders(); // إعادة تحميل الطلبات فوراً
                        break;
                }
            }
            
            // ==================== نظام إدارة الطاولات ====================
            
            /**
             * تبديل القسم (الطلبات/الطاولات)
             */
            showSection(section) {
                this.currentSection = section;
                
                // تحديث التابات
                document.querySelectorAll('.filter-tab').forEach(tab => {
                    tab.classList.remove('active');
                });
                
                if (section === 'orders') {
                    document.querySelector('[onclick="cashierSystem.showSection(\'orders\')"]').classList.add('active');
                    document.getElementById('orders-section').style.display = 'block';
                    document.getElementById('tables-section').style.display = 'none';
                    document.getElementById('orders-sub-tabs').style.display = 'flex';
                    document.querySelector('.panel-title').textContent = '📋 الطلبات';
                } else if (section === 'tables') {
                    document.querySelector('[onclick="cashierSystem.showSection(\'tables\')"]').classList.add('active');
                    document.getElementById('orders-section').style.display = 'none';
                    document.getElementById('tables-section').style.display = 'block';
                    document.getElementById('orders-sub-tabs').style.display = 'none';
                    document.querySelector('.panel-title').textContent = '🪑 الطاولات';
                    
                    // تحميل الطاولات
                    this.loadTables();
                }
            }
            
            /**
             * تحميل الطاولات
             */
            async loadTables() {
                try {
                    if (!window.db || !window.db.getTables) {
                        console.warn('⚠️ قاعدة البيانات غير متاحة لتحميل الطاولات');
                        return;
                    }
                    
                    const restaurantId = window.session.getRestaurantId();
                    const result = await window.db.getTables(restaurantId);
                    
                    if (result.success) {
                        this.tables = result.data || [];
                        await this.loadTableOrders(); // تحميل طلبات كل طاولة
                        this.displayTables();
                    } else {
                        console.error('خطأ في تحميل الطاولات:', result.error);
                    }
                } catch (error) {
                    console.error('خطأ في تحميل الطاولات:', error);
                }
            }
            
            /**
             * تحميل طلبات كل طاولة
             */
            async loadTableOrders() {
                for (let table of this.tables) {
                    // جلب جميع طلبات الطاولة
                    table.orders = this.orders.filter(order => 
                        order.table_id === table.id || 
                        order.table_number === table.table_number
                    );
                    
                    // حساب المجموع والعدد للطلبات النشطة فقط (غير المسلمة والملغية)
                    const activeOrders = table.orders.filter(order => 
                        order.order_status !== 'delivered' && order.order_status !== 'cancelled'
                    );
                    
                    table.totalAmount = activeOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
                    table.orderCount = activeOrders.length;
                }
            }
            
            /**
             * عرض الطاولات
             */
            displayTables() {
                const tablesGrid = document.getElementById('tables-grid');
                if (!tablesGrid) return;
                
                const filteredTables = this.getFilteredTables();
                
                if (filteredTables.length === 0) {
                    tablesGrid.innerHTML = `
                        <div class="col-span-full text-center py-12">
                            <div style="font-size: 3rem; margin-bottom: 20px;">🪑</div>
                            <h3 style="font-size: 1.2rem; color: #6b7280; margin-bottom: 10px;">لا توجد طاولات</h3>
                            <p style="color: #9ca3af;">تحقق من إعدادات الطاولات</p>
                        </div>
                    `;
                    return;
                }
                
                tablesGrid.innerHTML = filteredTables.map(table => {
                    const statusClass = this.getTableStatusClass(table.status);
                    const statusText = this.getTableStatusText(table.status);
                    const hasOrders = table.orderCount > 0;
                    
                    return `
                        <div class="table-card ${statusClass}" data-table-number="${table.table_number}" onclick="cashierSystem.selectTable('${table.table_number}')">
                            ${hasOrders ? `<div class="table-orders-count">${table.orderCount}</div>` : ''}
                            
                            <div class="table-header">
                                <div class="table-number">طاولة ${table.table_number}</div>
                                <div class="table-status ${statusClass}">${statusText}</div>
                            </div>
                            
                            <div class="table-info">
                                <div class="table-info-row">
                                    <span>المنطقة:</span>
                                    <span>${table.area}</span>
                                </div>
                                <div class="table-info-row">
                                    <span>السعة:</span>
                                    <span>${table.capacity} أشخاص</span>
                                </div>
                                ${table.is_vip ? `
                                    <div class="table-info-row">
                                        <span>VIP:</span>
                                        <span>👑</span>
                                    </div>
                                ` : ''}
                                ${hasOrders ? `
                                    <div class="table-info-row" style="color: #f97316;">
                                        <span>المبلغ:</span>
                                        <span>${table.totalAmount.toFixed(2)} ج.م</span>
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            }
            
            /**
             * اختيار طاولة
             */
            selectTable(tableNumber) {
                // الحصول على بيانات الطاولة من groupOrdersByTable
                const tableGroups = this.groupOrdersByTable();
                const tableData = tableGroups[tableNumber];
                
                if (!tableData) return;
                
                // إنشاء كائن الطاولة المُحدد
                this.selectedTable = {
                    number: tableNumber,
                    orders: tableData.orders,
                    totalAmount: tableData.totalAmount,
                    orderCount: tableData.orderCount,
                    latestOrder: tableData.latestOrder
                };
                
                // عرض معلومات الطاولة في اللوحة الجانبية فقط
                this.updateTableSelection(tableNumber);
                this.updateSelectedTableInfo(this.selectedTable);
            }
            
            // تم حذف دالة showTableDetails - يتم عرض التفاصيل في اللوحة الجانبية
            
            // تحديث التحديد المرئي للطاولات
            updateTableSelection(selectedTableNumber) {
                // إزالة التحديد من جميع الطاولات
                document.querySelectorAll('.table-card').forEach(card => {
                    card.classList.remove('selected');
                });
                
                // إضافة التحديد للطاولة المحددة
                const selectedCard = document.querySelector(`[data-table-number="${selectedTableNumber}"]`);
                if (selectedCard) {
                    selectedCard.classList.add('selected');
                }
            }
            
            // تحديث معلومات الطاولة المحددة في POS panel
            updateSelectedTableInfo(table) {
                const infoPanel = document.getElementById('selected-table-info');
                const posPanel = document.getElementById('pos-panel');
                if (!infoPanel) return;
                
                if (!table) {
                    infoPanel.style.display = 'none';
                    // إظهار محتوى POS الافتراضي
                    if (posPanel) {
                        const posHeader = posPanel.querySelector('.pos-header');
                        const posActions = posPanel.querySelector('.pos-actions');
                        if (posHeader) posHeader.style.display = 'block';
                        if (posActions) posActions.style.display = 'block';
                    }
                    return;
                }
                
                // إخفاء محتوى POS الافتراضي عند عرض تفاصيل الطاولة
                if (posPanel) {
                    const posHeader = posPanel.querySelector('.pos-header');
                    const posActions = posPanel.querySelector('.pos-actions');
                    if (posHeader) posHeader.style.display = 'none';
                    if (posActions) posActions.style.display = 'none';
                }
                
                const customerInfo = this.getTableCustomerInfo(table);
                
                infoPanel.innerHTML = `
                    <div style="text-align: center; margin-bottom: 20px; padding: 15px; background: rgba(249, 115, 22, 0.1); border-radius: 10px; border: 1px solid rgba(249, 115, 22, 0.2);">
                        <h3 style="color: #f97316; margin: 0 0 10px 0;">🪑 طاولة ${table.number}</h3>
                        <div style="color: #10b981; font-size: 18px; font-weight: bold;">
                            إجمالي: ${table.totalAmount.toFixed(2)} ج.م
                        </div>
                        <div style="color: #e0e0e0; font-size: 14px; margin-top: 5px;">
                            ${table.orderCount} طلب
                        </div>
                    </div>
                    

                    
                    ${customerInfo.name || customerInfo.phone ? `
                        <div style="margin-bottom: 15px; padding: 10px; background: rgba(255, 255, 255, 0.05); border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1);">
                            <strong style="color: #f97316;">👤 بيانات العميل</strong>
                            <div style="color: #e0e0e0; margin-top: 8px; font-size: 14px;">
                                ${customerInfo.name ? `الاسم: ${customerInfo.name}<br>` : ''}
                                ${customerInfo.phone ? `الواتس اب: ${customerInfo.phone}` : ''}
                            </div>
                        </div>
                    ` : ''}
                    
                    <div style="margin-bottom: 15px;">
                        <strong style="color: #f97316; display: block; margin-bottom: 10px;">📋 الطلبات (${table.orderCount})</strong>
                        ${table.orders && table.orders.filter(order => order.order_status !== 'delivered' && order.order_status !== 'cancelled').length > 0 ? `
                            <div style="max-height: 300px; overflow-y: auto;">
                                ${table.orders.filter(order => order.order_status !== 'delivered' && order.order_status !== 'cancelled').map(order => `
                                    <div style="background: rgba(255, 255, 255, 0.05); border-radius: 8px; padding: 12px; margin-bottom: 8px; border: 1px solid rgba(255, 255, 255, 0.1);">
                                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
                                            <span style="color: #f97316; font-weight: bold; font-size: 14px;">طلب #${order.id.substring(0, 6)}</span>
                                            <span class="status-${order.order_status}" style="padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: bold;">
                                                ${this.getStatusText(order.order_status)}
                                            </span>
                                        </div>
                                        <div style="font-size: 12px; color: #ccc;">
                                            <div>طاولة: ${order.table_number}</div>
                                            <div>${this.getTimeAgo(order.created_at)}</div>
                                            ${order.customer_name ? `<div>العميل: ${order.customer_name}</div>` : ''}
                                        </div>
                                        
                                        ${order.items && order.items.length > 0 ? `
                                            <div style="margin-top: 12px; padding-top: 10px; border-top: 2px solid rgba(249, 115, 22, 0.2);">
                                                <div style="color: #f97316; font-weight: bold; font-size: 13px; margin-bottom: 8px; display: flex; align-items: center; gap: 5px;">
                                                    <span>🍽️</span>
                                                    <span>المنتجات المطلوبة (${order.items.length})</span>
                                                </div>
                                                <div style="max-height: 160px; overflow-y: auto; padding: 5px 0;">
                                                    ${order.items.map((item, index) => `
                                                        <div style="background: rgba(255, 255, 255, 0.08); border-radius: 8px; padding: 8px 10px; margin-bottom: 6px; border-right: 3px solid #f97316;">
                                                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                                                                <div style="flex: 1; line-height: 1.3;">
                                                                    <div style="color: #ffffff; font-weight: bold; font-size: 12px; margin-bottom: 2px;">
                                                                        ${index + 1}. ${item.product_name_ar || item.product_name || 'منتج'}
                                                                    </div>
                                                                    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 3px;">
                                                                        ${item.selected_size ? `<span style="background: rgba(156, 163, 175, 0.2); color: #d1d5db; padding: 2px 6px; border-radius: 4px; font-size: 10px;">📏 ${item.selected_size}</span>` : ''}
                                                                        ${item.selected_flavor ? `<span style="background: rgba(251, 191, 36, 0.2); color: #fbbf24; padding: 2px 6px; border-radius: 4px; font-size: 10px;">🎨 ${item.selected_flavor}</span>` : ''}
                                                                    </div>
                                                                    ${item.special_requests ? `<div style="color: #fbbf24; font-size: 10px; font-style: italic; margin-top: 3px;">💬 ${item.special_requests}</div>` : ''}
                                                                </div>
                                                                <div style="text-align: left; margin-right: 8px; min-width: 70px;">
                                                                    <div style="color: #f97316; font-weight: bold; font-size: 13px; margin-bottom: 2px;">×${item.quantity}</div>
                                                                    <div style="color: #10b981; font-weight: bold; font-size: 11px;">${item.total_price ? item.total_price.toFixed(2) : '0.00'} ج.م</div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    `).join('')}
                                                </div>
                                            </div>
                                        ` : ''}
                                        
                                        <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.1);">
                                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                                                <div style="color: #10b981; font-weight: bold; font-size: 14px;">
                                                    إجمالي الطلب: ${order.total_amount.toFixed(2)} ج.م
                                                </div>
                                                <div style="display: flex; gap: 6px;">
                                                    <button onclick="cashierSystem.printOrderForKitchen('${order.id}')" style="background: linear-gradient(135deg, #f59e0b, #d97706); color: white; border: none; padding: 4px 8px; border-radius: 4px; font-size: 10px; cursor: pointer; transition: all 0.2s;">
                                                        👨‍🍳 مطبخ
                                                    </button>
                                                    <button onclick="cashierSystem.printOrderForBar('${order.id}')" style="background: linear-gradient(135deg, #8b5cf6, #7c3aed); color: white; border: none; padding: 4px 8px; border-radius: 4px; font-size: 10px; cursor: pointer; transition: all 0.2s;">
                                                        🍹 بار
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `
                            <p style="text-align: center; color: #6b7280; padding: 10px; font-size: 14px;">
                                لا توجد طلبات نشطة على هذه الطاولة
                            </p>
                        `}
                    </div>
                    
                    <!-- أزرار الإجراءات الرئيسية -->
                    <div style="position: sticky; bottom: 0; background: linear-gradient(135deg, #1a1f2e 0%, #2d3748 100%); padding: 15px; margin: 15px -15px -15px -15px; border-top: 2px solid #f97316; border-radius: 0 0 10px 10px;">
                        <div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;">
                            <button onclick="cashierSystem.printInvoice('${table.number}')" style="background: linear-gradient(135deg, #3b82f6, #1e40af); color: white; border: none; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-weight: bold; min-width: 110px; font-size: 11px;">
                                🖨️ طباعة فاتورة
                            </button>
                            <button onclick="cashierSystem.sendWhatsAppBill('${table.number}')" style="background: linear-gradient(135deg, #10b981, #059669); color: white; border: none; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-weight: bold; min-width: 110px; font-size: 11px;">
                                📱 إرسال واتساب
                            </button>
                            <button onclick="cashierSystem.closeTableBill('${table.number}')" style="background: linear-gradient(135deg, #ef4444, #dc2626); color: white; border: none; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-weight: bold; min-width: 110px; font-size: 11px;">
                                ✅ إقفال الشيك
                            </button>
                        </div>
                    </div>
                `;
                
                // تعديل الستايل لأخذ المساحة الكاملة
                infoPanel.style.display = 'block';
                infoPanel.style.height = 'calc(100vh - 200px)';
                infoPanel.style.maxHeight = 'none';
                infoPanel.style.overflow = 'auto';
            }
            
            /**
             * الحصول على معلومات العميل للطاولة
             */
            getTableCustomerInfo(table) {
                const latestOrder = table.orders
                    .filter(order => order.customer_name || order.customer_phone)
                    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                
                return {
                    name: latestOrder?.customer_name || null,
                    phone: latestOrder?.customer_phone || null
                };
            }
            
            // تم حذف دالة hideTableDetails - لم تعد هناك حاجة للموديل
            
            // إرسال فاتورة الطاولة عبر الواتساب
            async sendWhatsAppBill(tableNumber) {
                try {
                    console.log(`📱 إرسال فاتورة طاولة ${tableNumber} عبر الواتساب...`);
                    
                    // الحصول على طلبات الطاولة
                    const tableOrders = this.orders.filter(order => 
                        order.table_number === tableNumber && 
                        order.order_status !== 'delivered' &&
                        order.order_status !== 'cancelled'
                    );
                    
                    if (tableOrders.length === 0) {
                        alert('لا توجد طلبات نشطة على هذه الطاولة');
                        return;
                    }
                    
                    // الحصول على رقم هاتف العميل
                    const latestOrder = tableOrders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                    let customerPhone = latestOrder.customer_phone;
                    
                    if (!customerPhone) {
                        customerPhone = prompt('أدخل رقم الواتساب لإرسال الفاتورة:');
                        if (!customerPhone) return;
                    }
                    
                    // تنسيق رقم الهاتف للواتس اب API
                    customerPhone = this.formatWhatsAppNumber(customerPhone);
                    
                    // تكوين نص الفاتورة
                    const billText = await this.generateWhatsAppBillText(tableNumber, tableOrders);
                    
                    // ترميز النص للرابط
                    const encodedText = encodeURIComponent(billText);
                    
                    // إنشاء رابط الواتساب (بدون علامة + للرابط)
                    const phoneForUrl = customerPhone.replace('+', '');
                    const whatsappUrl = `https://wa.me/${phoneForUrl}?text=${encodedText}`;
                    
                    // فتح الرابط
                    window.open(whatsappUrl, '_blank');
                    
                    this.showSuccess(`✅ تم فتح الواتساب لإرسال فاتورة طاولة ${tableNumber} إلى ${customerPhone}`);
                    
                } catch (error) {
                    console.error('❌ خطأ في إرسال فاتورة الواتساب:', error);
                    this.showError('فشل في إرسال فاتورة الواتساب');
                }
            }
            
            // إنشاء نص فاتورة الواتساب
            async generateWhatsAppBillText(tableNumber, tableOrders) {
                // الحصول على معلومات المطعم
                const restaurantInfo = await this.getRestaurantInfo();
                
                // حساب التفاصيل
                const allTableItems = await this.getAllTableItems(tableOrders);
                console.log('🍽️ عناصر الطاولة:', allTableItems);
                console.log('📋 طلبات الطاولة:', tableOrders);
                
                const totalTableAmount = tableOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
                const latestOrder = tableOrders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                
                // تكوين نص الفاتورة
                let billText = `🏪 *${restaurantInfo.restaurant_name_ar || 'مطعم'}*\n`;
                billText += `📍 ${restaurantInfo.restaurant_address_ar || restaurantInfo.restaurant_address || ''}\n`;
                if (restaurantInfo.restaurant_phone) {
                    billText += `📞 ${restaurantInfo.restaurant_phone}\n`;
                }
                billText += `\n━━━━━━━━━━━━━━━━━━\n\n`;
                
                billText += `🪑 *فاتورة طاولة ${tableNumber}*\n`;
                billText += `📅 ${new Date().toLocaleDateString('ar-EG')}\n`;
                billText += `🕒 ${new Date().toLocaleTimeString('ar-EG')}\n\n`;
                
                if (latestOrder.customer_name) {
                    billText += `👤 العميل: ${latestOrder.customer_name}\n\n`;
                }
                
                billText += `📋 *تفاصيل الطلبات:*\n\n`;
                
                if (allTableItems.length > 0) {
                    allTableItems.forEach((item, index) => {
                        billText += `${index + 1}. *${item.product_name_ar || item.product_name}*\n`;
                        billText += `   الكمية: ${item.quantity}\n`;
                        billText += `   السعر: ${item.total_price?.toFixed(2) || '0.00'} ج.م\n\n`;
                    });
                } else {
                    billText += `لا توجد تفاصيل منتجات متاحة\n\n`;
                }
                
                billText += `━━━━━━━━━━━━━━━━━━\n`;
                billText += `💰 *إجمالي الفاتورة: ${totalTableAmount.toFixed(2)} ج.م*\n\n`;
                
                billText += `شكراً لزيارتكم 🙏\nنتطلع لخدمتكم مرة أخرى\n\n`;
                billText += `_تم إنشاء هذه الفاتورة بواسطة نظام إدارة المطاعم_`;
                
                return billText;
            }

            /**
             * طباعة فاتورة الطاولة
             */
            printTableBill(tableNumber) {
                // الحصول على طلبات الطاولة من البيانات الحالية
                const tableOrders = this.orders.filter(order => 
                    order.table_number === tableNumber && 
                    order.order_status !== 'delivered' &&
                    order.order_status !== 'cancelled'
                );
                
                if (tableOrders.length === 0) {
                    alert('لا توجد طلبات نشطة على هذه الطاولة');
                    return;
                }
                
                // استخدام printTableBill الموجود (نفس المنطق)
                this.printInvoice(tableNumber);
            }
            
            /**
             * تنسيق رقم الهاتف للواتس اب API
             */
            formatWhatsAppNumber(phone) {
                if (!phone) return null;
                
                // إزالة جميع الرموز غير الرقمية
                let cleanPhone = phone.replace(/[^\d]/g, '');
                
                // إضافة كود مصر إذا لم يكن موجوداً
                if (cleanPhone.startsWith('0')) {
                    cleanPhone = '20' + cleanPhone.substring(1);
                } else if (!cleanPhone.startsWith('20')) {
                    cleanPhone = '20' + cleanPhone;
                }
                
                // إضافة علامة + في البداية
                return '+' + cleanPhone;
            }

            /**
             * الاتصال بالعميل
             */
            callCustomer(phone) {
                if (!phone) return;
                
                // استخدام نفس وظيفة التنسيق
                const formattedPhone = this.formatWhatsAppNumber(phone);
                
                // فتح تطبيق الهاتف أو الواتس اب
                if (confirm(`هل تريد الاتصال بـ ${phone}؟`)) {
                    window.open(`tel:${formattedPhone}`, '_self');
                }
            }
            
            /**
             * البحث في الطاولات
             */
            searchTables() {
                const searchTerm = document.getElementById('tables-search').value.toLowerCase();
                this.searchTerm = searchTerm;
                this.displayTables();
            }
            
            /**
             * فلترة الطاولات حسب الحالة
             */
            filterTablesByStatus() {
                this.displayTables();
            }
            
            /**
             * الحصول على الطاولات المفلترة
             */
            getFilteredTables() {
                let filtered = this.tables;
                
                // فلترة البحث
                if (this.searchTerm) {
                    filtered = filtered.filter(table => 
                        table.table_number.toString().includes(this.searchTerm) ||
                        table.area.toLowerCase().includes(this.searchTerm)
                    );
                }
                
                // فلترة الحالة
                const statusFilter = document.getElementById('table-status-filter')?.value;
                if (statusFilter && statusFilter !== 'all') {
                    filtered = filtered.filter(table => table.status === statusFilter);
                }
                
                return filtered;
            }
            
            /**
             * الحصول على كلاس حالة الطاولة
             */
            getTableStatusClass(status) {
                switch (status) {
                    case 'available': return 'available';
                    case 'occupied': return 'occupied';
                    case 'inactive': return 'inactive';
                    default: return 'available';
                }
            }
            
            /**
             * الحصول على نص حالة الطاولة
             */
            getTableStatusText(status) {
                switch (status) {
                    case 'available': return 'متاحة';
                    case 'occupied': return 'محجوزة';
                    case 'inactive': return 'غير نشطة';
                    default: return 'متاحة';
                }
            }

            /**
             * الحصول على معلومات المطعم
             */
            async getRestaurantInfo() {
                try {
                    const restaurantId = window.session.getRestaurantId();
                    if (!restaurantId) {
                        return {
                            restaurant_name_ar: 'مطعم',
                            restaurant_address: '',
                            restaurant_phone: ''
                        };
                    }

                    const restaurant = await window.db.getRestaurant(restaurantId);
                    return restaurant || {
                        restaurant_name_ar: 'مطعم',
                        restaurant_address: '',
                        restaurant_phone: ''
                    };
                } catch (error) {
                    console.error('خطأ في الحصول على معلومات المطعم:', error);
                    return {
                        restaurant_name_ar: 'مطعم',
                        restaurant_address: '',
                        restaurant_phone: ''
                    };
                }
            }

            /**
             * الحصول على جميع عناصر الطاولة
             */
            async getAllTableItems(tableOrders) {
                const allItems = [];
                
                for (const order of tableOrders) {
                    console.log(`🔍 فحص الطلب ${order.id}:`, order);
                    
                    // إذا كانت العناصر موجودة في الطلب مباشرة (الحقل الجديد)
                    if (order.items && Array.isArray(order.items)) {
                        order.items.forEach(item => {
                            allItems.push({
                                product_name_ar: item.product_name_ar || item.product_name || 'منتج',
                                product_name: item.product_name || item.product_name_ar || 'منتج',
                                quantity: item.quantity || 1,
                                total_price: item.total_price || item.price || 0
                            });
                        });
                    } 
                    // التحقق من الحقل القديم للتوافق
                    else if (order.order_items && Array.isArray(order.order_items)) {
                        order.order_items.forEach(item => {
                            allItems.push({
                                product_name_ar: item.product_name_ar || item.product_name || 'منتج',
                                product_name: item.product_name || item.product_name_ar || 'منتج',
                                quantity: item.quantity || 1,
                                total_price: item.total_price || item.price || 0
                            });
                        });
                    } else {
                        // محاولة الحصول على العناصر من قاعدة البيانات
                        try {
                            const orderWithItems = await window.db.getOrderWithItems(order.id);
                            if (orderWithItems && orderWithItems.order_items) {
                                orderWithItems.order_items.forEach(item => {
                                    allItems.push({
                                        product_name_ar: item.product_name_ar || item.product_name || 'منتج',
                                        product_name: item.product_name || item.product_name_ar || 'منتج',
                                        quantity: item.quantity || 1,
                                        total_price: item.total_price || item.price || 0
                                    });
                                });
                            }
                        } catch (error) {
                            console.error('خطأ في الحصول على عناصر الطلب:', error);
                        }
                    }
                }
                
                console.log('🍽️ إجمالي العناصر:', allItems);
                return allItems;
            }



            /**
             * طباعة إيصال الطلب
             */
            printOrderReceipt(orderId) {
                const order = this.orders.find(o => o.id === orderId);
                if (!order) {
                    this.showError('الطلب غير موجود');
                    return;
                }

                // استخدام نفس نظام الطباعة الموجود
                this.printInvoice(order);
            }

            /**
             * تنظيف البيانات القديمة لتحسين الأداء
             */
            cleanOldData(newOrders) {
                try {
                    // تنظيف الطلبات المسلمة القديمة (أقدم من 24 ساعة)
                    const twentyFourHoursAgo = Date.now() - (24 * 60 * 60 * 1000);
                    
                    if (this.orders) {
                        const oldDeliveredOrders = this.orders.filter(order => 
                            order.order_status === 'delivered' && 
                            new Date(order.created_at).getTime() < twentyFourHoursAgo
                        );
                        
                        if (oldDeliveredOrders.length > 50) {
                            console.log(`🧹 تنظيف ${oldDeliveredOrders.length} طلب قديم مسلم لتحسين الأداء`);
                        }
                    }
                    
                    // تنظيف كاش المتصفح إذا كان كبيراً
                    if (window.localStorage.length > 100) {
                        const cacheKeys = Object.keys(localStorage).filter(key => 
                            key.startsWith('voro_cache_') && 
                            key.includes('old_')
                        );
                        
                        cacheKeys.slice(0, 20).forEach(key => {
                            localStorage.removeItem(key);
                        });
                    }
                    
                    // إجبار تنظيف الذاكرة إذا أمكن
                    if (window.gc && typeof window.gc === 'function') {
                        window.gc();
                    }
                    
                } catch (error) {
                    console.warn('تحذير: مشكلة في تنظيف البيانات:', error);
                }
            }

            /**
             * طباعة طلب للمطبخ مع اختيار الأصناف
             */
            async printOrderForKitchen(orderId) {
                try {
                    const order = this.orders.find(o => o.id === orderId);
                    if (!order) {
                        this.showError('الطلب غير موجود');
                        return;
                    }

                    if (!order.items || order.items.length === 0) {
                        this.showError('لا توجد أصناف في هذا الطلب');
                        return;
                    }

                    // إظهار نافذة اختيار الأصناف
                    this.showItemSelectionModal(order, 'kitchen');
                    
                } catch (error) {
                    console.error('خطأ في طباعة طلب المطبخ:', error);
                    this.showError('فشل في طباعة طلب المطبخ');
                }
            }

            /**
             * إظهار نافذة اختيار الأصناف للطباعة
             */
            showItemSelectionModal(order, printType) {
                // إنشاء نافذة modal
                const modal = document.createElement('div');
                modal.style.cssText = `
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: rgba(0, 0, 0, 0.8);
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    z-index: 10000;
                `;

                const modalContent = document.createElement('div');
                modalContent.style.cssText = `
                    background: white;
                    border-radius: 10px;
                    padding: 20px;
                    max-width: 500px;
                    max-height: 70vh;
                    overflow-y: auto;
                    direction: rtl;
                `;

                modalContent.innerHTML = `
                    <h2 style="text-align: center; margin-bottom: 20px; color: #333;">
                        اختيار الأصناف للطباعة - ${printType === 'kitchen' ? 'المطبخ' : 'البار'}
                    </h2>
                    <p style="text-align: center; margin-bottom: 20px; color: #666;">
                        طاولة ${order.table_number} - طلب #${order.id.substring(0, 8)}
                    </p>
                    
                    <div style="margin-bottom: 20px;">
                        <label style="display: flex; align-items: center; font-weight: bold; margin-bottom: 15px;">
                            <input type="checkbox" id="selectAllItems" style="margin-left: 10px; transform: scale(1.2);" checked>
                            تحديد جميع الأصناف
                        </label>
                    </div>
                    
                    <div id="itemsList" style="border: 1px solid #ddd; border-radius: 5px; padding: 15px; max-height: 300px; overflow-y: auto;">
                        ${order.items.map((item, index) => `
                            <label style="display: flex; align-items: center; margin-bottom: 10px; padding: 10px; border: 1px solid #eee; border-radius: 5px; background: #f9f9f9;">
                                <input type="checkbox" class="item-checkbox" data-index="${index}" style="margin-left: 10px; transform: scale(1.2);" checked>
                                <div style="flex: 1;">
                                    <strong>${item.product_name_ar || item.product_name || 'منتج'}</strong>
                                    <br>
                                    <small style="color: #666;">الكمية: ${item.quantity}</small>
                                    ${item.selected_size ? `<br><small style="color: #666;">الحجم: ${item.selected_size}</small>` : ''}
                                    ${item.selected_flavor ? `<br><small style="color: #666;">الطعم: ${item.selected_flavor}</small>` : ''}
                                    ${item.special_requests ? `<br><small style="color: #e74c3c;"><em>ملاحظات: ${item.special_requests}</em></small>` : ''}
                                </div>
                            </label>
                        `).join('')}
                    </div>
                    
                    <div style="display: flex; gap: 10px; justify-content: center; margin-top: 20px;">
                        <button id="printSelectedBtn" style="background: #28a745; color: white; border: none; padding: 12px 24px; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 14px;">
                            🖨️ طباعة المحدد
                        </button>
                        <button id="cancelPrintBtn" style="background: #dc3545; color: white; border: none; padding: 12px 24px; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 14px;">
                            ❌ إلغاء
                        </button>
                    </div>
                `;

                modal.appendChild(modalContent);
                document.body.appendChild(modal);

                // تفعيل وظائف النافذة
                this.setupModalFunctions(modal, order, printType);
            }

            /**
             * تفعيل وظائف نافذة اختيار الأصناف
             */
            setupModalFunctions(modal, order, printType) {
                const selectAllCheckbox = modal.querySelector('#selectAllItems');
                const itemCheckboxes = modal.querySelectorAll('.item-checkbox');
                const printBtn = modal.querySelector('#printSelectedBtn');
                const cancelBtn = modal.querySelector('#cancelPrintBtn');

                // وظيفة تحديد/إلغاء تحديد الكل
                selectAllCheckbox.addEventListener('change', () => {
                    itemCheckboxes.forEach(checkbox => {
                        checkbox.checked = selectAllCheckbox.checked;
                    });
                });

                // مراقبة تغيير الأصناف الفردية
                itemCheckboxes.forEach(checkbox => {
                    checkbox.addEventListener('change', () => {
                        const checkedCount = Array.from(itemCheckboxes).filter(cb => cb.checked).length;
                        selectAllCheckbox.checked = checkedCount === itemCheckboxes.length;
                        selectAllCheckbox.indeterminate = checkedCount > 0 && checkedCount < itemCheckboxes.length;
                    });
                });

                // طباعة الأصناف المحددة
                printBtn.addEventListener('click', () => {
                    const selectedItems = [];
                    itemCheckboxes.forEach(checkbox => {
                        if (checkbox.checked) {
                            const index = parseInt(checkbox.dataset.index);
                            selectedItems.push(order.items[index]);
                        }
                    });

                    if (selectedItems.length === 0) {
                        alert('يجب اختيار صنف واحد على الأقل للطباعة');
                        return;
                    }

                    // إغلاق النافذة
                    document.body.removeChild(modal);
                    
                    // طباعة الأصناف المحددة
                    if (printType === 'kitchen') {
                        this.printSelectedKitchenItems(order, selectedItems);
                    } else {
                        this.printSelectedBarItems(order, selectedItems);
                    }
                });

                // إلغاء الطباعة
                cancelBtn.addEventListener('click', () => {
                    document.body.removeChild(modal);
                });

                // إغلاق النافذة عند النقر خارجها
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        document.body.removeChild(modal);
                    }
                });
            }

            /**
             * طباعة الأصناف المحددة للمطبخ
             */
            printSelectedKitchenItems(order, selectedItems) {
                const kitchenContent = `
                    <div style="direction: rtl; text-align: center;">
                        <h2>طلب المطبخ</h2>
                        <p>رقم الطلب: ${order.id}</p>
                        <p>رقم الطاولة: ${order.table_number}</p>
                        <p>التاريخ والوقت: ${new Date().toLocaleString('ar-EG')}</p>
                        <hr>
                        
                        <h3>العناصر المحددة:</h3>
                        <ul style="list-style: none; text-align: right;">
                            ${selectedItems.map((item, index) => `
                                <li style="margin-bottom: 15px; border-bottom: 1px solid #ccc; padding-bottom: 10px;">
                                    <strong>${index + 1}. ${item.product_name_ar || item.product_name || 'منتج'}</strong>
                                    <br>الكمية: ${item.quantity}
                                    ${item.selected_size ? `<br>الحجم: ${item.selected_size}` : ''}
                                    ${item.selected_flavor ? `<br>الطعم: ${item.selected_flavor}` : ''}
                                    ${item.special_requests ? `<br><em>ملاحظات خاصة: ${item.special_requests}</em>` : ''}
                                </li>
                            `).join('')}
                        </ul>
                        
                        <hr>
                        <p>حالة الطلب: ${this.getStatusText(order.order_status)}</p>
                        ${order.customer_name ? `<p>اسم العميل: ${order.customer_name}</p>` : ''}
                        <p style="font-size: 12px; color: #666;">تم طباعة ${selectedItems.length} من ${order.items.length} صنف</p>
                    </div>
                `;

                this.printContent(kitchenContent, 'طباعة المطبخ - أصناف محددة');
            }

            /**
             * طباعة طلب للبار (مبسط)
             */
            async printOrderForBar(orderId) {
                try {
                    const order = this.orders.find(o => o.id === orderId);
                    if (!order) {
                        this.showError('الطلب غير موجود');
                        return;
                    }

                    // تصفية المشروبات والعناصر المتعلقة بالبار فقط
                    const barItems = order.items ? order.items.filter(item => {
                        const itemName = (item.product_name || item.product_name_ar || '').toLowerCase();
                        return itemName.includes('مشروب') || itemName.includes('عصير') || itemName.includes('قهوة') || 
                               itemName.includes('شاي') || itemName.includes('كولا') || itemName.includes('ماء') ||
                               itemName.includes('كافيه') || itemName.includes('كابتشينو') || itemName.includes('لاتيه') ||
                               itemName.includes('اسبريسو') || itemName.includes('چوكليت') || itemName.includes('شوكولا') ||
                               itemName.includes('سموثي') || itemName.includes('ميلك شيك') || itemName.includes('آيس') ||
                               itemName.includes('بارد') || itemName.includes('ساخن') || itemName.includes('شراب') ||
                               itemName.includes('نسكافيه') || itemName.includes('تركي') || itemName.includes('عربي') ||
                               itemName.includes('pepsi') || itemName.includes('coca') || itemName.includes('sprite') ||
                               itemName.includes('fanta') || itemName.includes('juice') || itemName.includes('water') ||
                               itemName.includes('coffee') || itemName.includes('tea') || itemName.includes('drink');
                    }) : [];

                    if (barItems.length === 0) {
                        // إذا لم توجد مشروبات، اسأل المستخدم عما إذا كان يريد طباعة جميع المنتجات للبار
                        const printAll = confirm('لا توجد مشروبات في هذا الطلب.\nهل تريد طباعة جميع المنتجات للبار؟');
                        if (!printAll) {
                            return;
                        }
                        // استخدام جميع المنتجات
                        barItems.push(...order.items);
                    }

                    // إنشاء محتوى الطباعة للبار
                    const barContent = `
                        <div style="direction: rtl; text-align: center;">
                            <h2>طلب البار</h2>
                            <p>رقم الطلب: ${order.id}</p>
                            <p>رقم الطاولة: ${order.table_number}</p>
                            <p>التاريخ والوقت: ${new Date().toLocaleString('ar-EG')}</p>
                            <hr>
                            
                            <h3>المشروبات المطلوبة:</h3>
                            <ul style="list-style: none; text-align: right;">
                                ${barItems.map((item, index) => `
                                    <li style="margin-bottom: 15px; border-bottom: 1px solid #ccc; padding-bottom: 10px;">
                                        <strong>${index + 1}. ${item.product_name_ar || item.product_name || 'مشروب'}</strong>
                                        <br>الكمية: ${item.quantity}
                                        ${item.selected_size ? `<br>الحجم: ${item.selected_size}` : ''}
                                        ${item.selected_flavor ? `<br>الطعم: ${item.selected_flavor}` : ''}
                                        ${item.special_requests ? `<br><em>ملاحظات خاصة: ${item.special_requests}</em>` : ''}
                                    </li>
                                `).join('')}
                            </ul>
                            
                            <hr>
                            <p>حالة الطلب: ${this.getStatusText(order.order_status)}</p>
                            ${order.customer_name ? `<p>اسم العميل: ${order.customer_name}</p>` : ''}
                        </div>
                    `;

                    // طباعة المحتوى
                    this.printContent(barContent, 'طباعة البار');
                    
                } catch (error) {
                    console.error('خطأ في طباعة طلب البار:', error);
                    this.showError('فشل في طباعة طلب البار');
                }
            }

            /**
             * طباعة محتوى عام
             */
            printContent(content, title = 'طباعة') {
                try {
                    // إنشاء نافذة طباعة جديدة
                    const printWindow = window.open('', '_blank', 'width=800,height=600');
                    
                    if (!printWindow) {
                        this.showError('لم نتمكن من فتح نافذة الطباعة. تأكد من السماح للنوافذ المنبثقة.');
                        return;
                    }

                    printWindow.document.write(`
                        <!DOCTYPE html>
                        <html>
                        <head>
                            <title>${title}</title>
                            <meta charset="UTF-8">
                            <style>
                                body { 
                                    font-family: Arial, sans-serif;
                                    margin: 20px;
                                    line-height: 1.6;
                                }
                                @media print {
                                    body { margin: 10px; }
                                }
                            </style>
                        </head>
                        <body onload="window.print(); window.close();">
                            ${content}
                        </body>
                        </html>
                    `);

                    printWindow.document.close();
                    
                } catch (error) {
                    console.error('خطأ في الطباعة:', error);
                    this.showError('فشل في عملية الطباعة');
                }
            }
        } // نهاية كلاس CashierSystem

        // مدير إعدادات الطباعة المحسّن - موديل منبثق
        window.printSettingsManager = {
            isOpen: false,
            isMinimized: false,
            isMaximized: false,
            isInitialized: false,
            availablePrinters: [],
            dailyPrintCount: 0,
            lastOrderData: null,
            
            init() {
                if (this.isInitialized) return;
                
                // إعداد أزرار التبديل للموديل
                const mainToggleBtn = document.getElementById('print-settings-main-toggle');
                const modalCloseBtn = document.getElementById('modal-close-btn');
                const modalOverlay = document.getElementById('print-modal-overlay');
                const minimizeBtn = document.querySelector('.minimize-btn');
                const maximizeBtn = document.querySelector('.maximize-btn');
                
                // زر فتح الموديل من الهيدر
                if (mainToggleBtn) {
                    mainToggleBtn.addEventListener('click', () => {
                        this.openModal();
                    });
                }
                
                // زر إغلاق الموديل
                if (modalCloseBtn) {
                    modalCloseBtn.addEventListener('click', () => {
                        this.closeModal();
                    });
                }

                // زر تصغير الموديل
                if (minimizeBtn) {
                    minimizeBtn.addEventListener('click', () => {
                        this.minimizeModal();
                    });
                }

                // زر تكبير الموديل
                if (maximizeBtn) {
                    maximizeBtn.addEventListener('click', () => {
                        this.maximizeModal();
                    });
                }
                
                // إغلاق الموديل عند النقر على الخلفية
                if (modalOverlay) {
                    modalOverlay.addEventListener('click', (e) => {
                        if (e.target === modalOverlay) {
                            this.closeModal();
                        }
                    });
                }
                
                // إغلاق الموديل بالـ ESC
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && this.isOpen) {
                        this.closeModal();
                    }
                });
                    
                // تحميل الإعدادات المحفوظة
                this.loadSettings();
                this.updateStatus();
                this.loadDailyCount();
                
                // إعداد الأحداث
                this.setupEventListeners();
                
                // تحديث حالة الطابعة
                this.updatePrinterStatus();
                
                this.isInitialized = true;
                console.log('✅ تم تهيئة مدير إعدادات الطباعة المحسّن');
            },
            
            openModal() {
                const modalOverlay = document.getElementById('print-modal-overlay');
                const mainToggleBtn = document.getElementById('print-settings-main-toggle');
                
                if (modalOverlay && !this.isOpen) {
                    this.isOpen = true;
                    modalOverlay.classList.add('active');
                    
                    // إعادة ضبط الحالة إذا كان مصغراً
                    if (this.isMinimized) {
                        this.isMinimized = false;
                        const modalContainer = document.querySelector('.print-modal-container');
                        const minimizeBtn = document.querySelector('.minimize-btn');
                        if (modalContainer) modalContainer.classList.remove('minimized');
                        if (minimizeBtn) minimizeBtn.textContent = '−';
                    }
                    
                    document.body.style.overflow = 'hidden'; // منع التمرير
                    
                    if (mainToggleBtn) {
                        mainToggleBtn.classList.add('active');
                    }
                    
                    // تحديث البيانات عند فتح الموديل
                    setTimeout(() => {
                        this.updateStatus();
                    }, 300);
                }
            },
            
            closeModal() {
                const modalOverlay = document.getElementById('print-modal-overlay');
                const mainToggleBtn = document.getElementById('print-settings-main-toggle');
                
                if (modalOverlay && this.isOpen) {
                    this.isOpen = false;
                    modalOverlay.classList.remove('active');
                    document.body.style.overflow = ''; // إعادة التمرير
                    
                    if (mainToggleBtn) {
                        mainToggleBtn.classList.remove('active');
                    }
                    
                    // حفظ الإعدادات عند الإغلاق
                    this.saveSettings();
                }
            },

            minimizeModal() {
                const modalOverlay = document.getElementById('print-modal-overlay');
                const modalContainer = document.querySelector('.print-modal-container');
                const minimizeBtn = document.querySelector('.minimize-btn');
                
                if (modalContainer && modalOverlay) {
                    this.isMinimized = !this.isMinimized;
                    modalContainer.classList.toggle('minimized', this.isMinimized);
                    modalOverlay.classList.toggle('minimized', this.isMinimized);
                    
                    if (minimizeBtn) {
                        minimizeBtn.textContent = this.isMinimized ? '+' : '−';
                        minimizeBtn.title = this.isMinimized ? 'استعادة' : 'تصغير';
                    }

                    // إذا قمنا بالتصغير، يجب السماح بالتمرير في الصفحة الخلفية
                    document.body.style.overflow = this.isMinimized ? '' : 'hidden';
                }
            },

            maximizeModal() {
                const modalContainer = document.querySelector('.print-modal-container');
                const maximizeBtn = document.querySelector('.maximize-btn');
                
                if (modalContainer) {
                    this.isMaximized = !this.isMaximized;
                    modalContainer.classList.toggle('maximized', this.isMaximized);
                    
                    if (maximizeBtn) {
                        maximizeBtn.textContent = this.isMaximized ? '❐' : '⬜';
                        maximizeBtn.title = this.isMaximized ? 'استعادة الحجم' : 'تكبير كامل';
                    }

                    // إذا كان مكبراً، نضمن عدم التصغير في نفس الوقت
                    if (this.isMaximized && this.isMinimized) {
                        this.minimizeModal();
                    }
                }
            },
            
            toggleModal() {
                if (this.isOpen) {
                    this.closeModal();
                } else {
                    this.openModal();
                }
            },
            
            setupEventListeners() {
                // مراقبة تغيير نوع الطابعة
                const printerType = document.getElementById('printer-type');
                if (printerType) {
                    printerType.addEventListener('change', (e) => {
                        this.onPrinterTypeChange(e.target.value);
                    });
                }
                
                // مراقبة تغيير الوضع الافتراضي
                const defaultMode = document.getElementById('default-print-mode');
                if (defaultMode) {
                    defaultMode.addEventListener('change', (e) => {
                        this.saveDefaultMode(e.target.value);
                    });
                }
                
                // مراقبة تغيير الطابعة المحلية
                const localPrinter = document.getElementById('local-printer-select');
                if (localPrinter) {
                    localPrinter.addEventListener('change', (e) => {
                        this.onLocalPrinterChange(e.target.value);
                    });
                }
                
                // مراقبة تغيير الإعدادات الأخرى
                const elements = [
                    'show-logo', 'show-qr', 'show-footer', 'print-size', 'print-copies',
                    'auto-print-enabled', 'print-on-order-ready', 'skip-print-dialog'
                ];
                
                elements.forEach(id => {
                    const element = document.getElementById(id);
                    if (element) {
                        element.addEventListener('change', () => this.saveSettings());
                    }
                });
            },
            
            onPrinterTypeChange(type) {
                const localPrinterCard = document.getElementById('local-printer-card');
                const printerInfo = document.getElementById('printer-info');
                
                if (localPrinterCard && printerInfo) {
                    switch(type) {
                        case 'local':
                            localPrinterCard.style.display = 'block';
                            printerInfo.innerHTML = '<small>سيتم استخدام الطابعة المحلية المحددة</small>';
                            this.detectPrinters();
                            break;
                        case 'network':
                            localPrinterCard.style.display = 'none';
                            printerInfo.innerHTML = '<small>سيتم استخدام طابعة الشبكة</small>';
                            break;
                        default:
                            localPrinterCard.style.display = 'none';
                            printerInfo.innerHTML = '<small>سيتم استخدام نافذة طباعة المتصفح</small>';
                    }
                }
                this.saveSettings();
            },
            
            onLocalPrinterChange(printerId) {
                const settings = this.getSettings();
                settings.selectedPrinter = printerId;
                localStorage.setItem('vooro_print_settings', JSON.stringify(settings));
                this.updateStatus();
            },
            
            saveDefaultMode(mode) {
                const settings = this.getSettings();
                settings.defaultMode = mode;
                localStorage.setItem('vooro_print_settings', JSON.stringify(settings));
                this.updateStatus();
                
                if (mode) {
                    this.showSuccess(`✅ تم تعيين الوضع الافتراضي: ${this.getModeText(mode)}`);
                }
            },
            
            saveSettings() {
                const settings = {
                    // إعدادات أساسية
                    defaultMode: this.getElementValue('default-print-mode'),
                    printerType: this.getElementValue('printer-type'),
                    selectedPrinter: this.getElementValue('local-printer-select'),
                    
                    // تخصيص الفاتورة
                    showLogo: this.getElementChecked('show-logo'),
                    showQR: this.getElementChecked('show-qr'),
                    showFooter: this.getElementChecked('show-footer'),
                    
                    // إعدادات الطباعة
                    printSize: this.getElementValue('print-size'),
                    printCopies: parseInt(this.getElementValue('print-copies')) || 1,
                    
                    // إعدادات تلقائية
                    autoPrintEnabled: this.getElementChecked('auto-print-enabled'),
                    printOnOrderReady: this.getElementChecked('print-on-order-ready'),
                    skipPrintDialog: this.getElementChecked('skip-print-dialog'),
                    
                    // معلومات الحفظ
                    lastSaved: new Date().toISOString(),
                    isGlobal: true // إعدادات عامة
                };
                
                localStorage.setItem('vooro_print_settings', JSON.stringify(settings));
                this.updateStatus();
                this.showSuccess('✅ تم حفظ الإعدادات الدائمة');
            },
            
            // كشف الطابعات المحلية
            async detectPrinters() {
                try {
                    const localPrinterSelect = document.getElementById('local-printer-select');
                    if (!localPrinterSelect) return;
                    
                    // مسح الخيارات الحالية
                    localPrinterSelect.innerHTML = '<option value="">جاري البحث عن طابعات...</option>';
                    
                    // محاولة استخدام Web Print API إذا كان متاحاً
                    if ('navigator' in window && 'print' in navigator) {
                        // التحقق من وجود طابعات النظام
                        const printers = await this.getSystemPrinters();
                        this.updatePrintersList(printers);
                    } else {
                        // استخدام الطرق التقليدية
                        this.getFallbackPrinters();
                    }
                    
                } catch (error) {
                    console.error('خطأ في كشف الطابعات:', error);
                    this.showError('فشل في العثور على طابعات');
                }
            },
            
            async getSystemPrinters() {
                // محاولة الحصول على قائمة الطابعات من النظام
                try {
                    // هذا مثال نظري - قد يتطلب Web Print API أو Chrome extensions
                    const printers = [
                        { id: 'default', name: 'الطابعة الافتراضية', status: 'ready' },
                        { id: 'thermal', name: 'Thermal Receipt Printer', status: 'ready' },
                        { id: 'laser', name: 'HP LaserJet', status: 'ready' }
                    ];
                    return printers;
                } catch (error) {
                    console.warn('لا يمكن الوصول لطابعات النظام:', error);
                    return [];
                }
            },
            
            getFallbackPrinters() {
                // طابعات افتراضية عامة
                const fallbackPrinters = [
                    { id: 'browser-default', name: 'الطابعة الافتراضية للمتصفح', status: 'ready' },
                    { id: 'thermal-58mm', name: 'Thermal 58mm (للفواتير)', status: 'ready' },
                    { id: 'thermal-80mm', name: 'Thermal 80mm (للفواتير)', status: 'ready' },
                    { id: 'a4-printer', name: 'A4 Printer (للتقارير)', status: 'ready' }
                ];
                this.updatePrintersList(fallbackPrinters);
            },
            
            updatePrintersList(printers) {
                const localPrinterSelect = document.getElementById('local-printer-select');
                if (!localPrinterSelect) return;
                
                localPrinterSelect.innerHTML = '<option value="">اختر طابعة...</option>';
                
                this.availablePrinters = printers;
                
                printers.forEach(printer => {
                    const option = document.createElement('option');
                    option.value = printer.id;
                    option.textContent = `${printer.name} ${printer.status === 'ready' ? '✅' : '⚠️'}`;
                    localPrinterSelect.appendChild(option);
                });
                
                // تحديد الطابعة المحفوظة إذا كانت موجودة
                const savedSettings = this.getSettings();
                if (savedSettings.selectedPrinter) {
                    localPrinterSelect.value = savedSettings.selectedPrinter;
                }
            },
            
            loadSettings() {
                const settings = this.getSettings();
                
                // إعدادات أساسية
                this.setElementValue('default-print-mode', settings.defaultMode || '');
                this.setElementValue('printer-type', settings.printerType || 'browser');
                this.setElementValue('local-printer-select', settings.selectedPrinter || '');
                
                // تخصيص الفاتورة
                this.setElementChecked('show-logo', settings.showLogo !== false);
                this.setElementChecked('show-qr', settings.showQR !== false);
                this.setElementChecked('show-footer', settings.showFooter !== false);
                
                // إعدادات الطباعة
                this.setElementValue('print-size', settings.printSize || 'A4');
                this.setElementValue('print-copies', settings.printCopies || 1);
                
                // إعدادات تلقائية
                this.setElementChecked('auto-print-enabled', settings.autoPrintEnabled || false);
                this.setElementChecked('print-on-order-ready', settings.printOnOrderReady || false);
                this.setElementChecked('skip-print-dialog', settings.skipPrintDialog || false);
                
                // تحديث واجهة نوع الطابعة
                this.onPrinterTypeChange(settings.printerType || 'browser');
            },
            
            getSettings() {
                const saved = localStorage.getItem('vooro_print_settings');
                return saved ? JSON.parse(saved) : {};
            },
            
            updateStatus() {
                const settings = this.getSettings();
                
                // تحديث الطابعة النشطة
                const activePrinterEl = document.getElementById('active-printer');
                if (activePrinterEl) {
                    const printerType = settings.printerType || 'browser';
                    const selectedPrinter = settings.selectedPrinter;
                    
                    if (printerType === 'local' && selectedPrinter) {
                        const printer = this.availablePrinters.find(p => p.id === selectedPrinter);
                        activePrinterEl.textContent = printer ? printer.name : 'طابعة محلية';
                    } else if (printerType === 'network') {
                        activePrinterEl.textContent = 'طابعة الشبكة';
                    } else {
                        activePrinterEl.textContent = 'المتصفح';
                    }
                }
                
                // تحديث الوضع الحالي
                const currentModeEl = document.getElementById('current-mode');
                if (currentModeEl) {
                    currentModeEl.textContent = settings.defaultMode ? 
                        this.getModeText(settings.defaultMode) : 'غير محدد';
                }
                
                // تحديث آخر طباعة    
                const lastPrintEl = document.getElementById('last-print');
                if (lastPrintEl) {
                    if (settings.lastPrint) {
                        const date = new Date(settings.lastPrint);
                        lastPrintEl.textContent = date.toLocaleString('ar-EG');
                    } else {
                        lastPrintEl.textContent = 'لا يوجد';
                    }
                }
                
                // تحديث عداد الطباعات اليومية
                const dailyCountEl = document.getElementById('daily-print-count');
                if (dailyCountEl) {
                    dailyCountEl.textContent = this.dailyPrintCount.toString();
                }
                
                // تحديث حالة الاتصال
                this.updateConnectionStatus();
            },
            
            updateConnectionStatus() {
                const connectionEl = document.getElementById('connection-status');
                if (connectionEl) {
                    const isOnline = navigator.onLine;
                    connectionEl.textContent = isOnline ? 'متصل' : 'غير متصل';
                    connectionEl.className = isOnline ? 'status-online' : 'status-offline';
                }
            },
            
            updatePrinterStatus() {
                // فحص حالة الطابعة المحددة
                const settings = this.getSettings();
                if (settings.printerType === 'local' && settings.selectedPrinter) {
                    // يمكن إضافة فحص حالة الطابعة هنا
                    console.log('فحص حالة الطابعة:', settings.selectedPrinter);
                }
            },
            
            loadDailyCount() {
                const today = new Date().toDateString();
                const savedCount = localStorage.getItem(`print_count_${today}`);
                this.dailyPrintCount = savedCount ? parseInt(savedCount) : 0;
            },
            
            incrementDailyCount() {
                this.dailyPrintCount++;
                const today = new Date().toDateString();
                localStorage.setItem(`print_count_${today}`, this.dailyPrintCount.toString());
                this.updateStatus();
            },
            
            getModeText(mode) {
                const modes = {
                    'direct': 'طباعة مباشرة',
                    'preview': 'معاينة ثم طباعة',
                    'download': 'حفظ كـ PDF',
                    'share': 'مشاركة'
                };
                return modes[mode] || mode;
            },
            
            async printSelected(mode) {
                if (!window.cashierSystem?.selectedOrder) {
                    this.showError('يرجى اختيار طلب أولاً');
                    return;
                }
                
                try {
                    await this.executePrintWithSettings(
                        window.cashierSystem.selectedOrder.table_number, 
                        mode
                    );
                    
                } catch (error) {
                    this.showError('فشل في الطباعة');
                    console.error('Print error:', error);
                }
            },
            
            // دالة الطباعة مع تطبيق الإعدادات
            async executePrintWithSettings(tableNumber, mode = null) {
                const settings = this.getSettings();
                const printMode = mode || settings.defaultMode || 'direct';
                
                try {
                    // حفظ معلومات آخر طلب
                    if (window.cashierSystem?.selectedOrder) {
                        this.lastOrderData = window.cashierSystem.selectedOrder;
                    }
                    
                    // تطبيق الطباعة حسب نوع الطابعة
                    if (settings.printerType === 'local' && settings.selectedPrinter) {
                        await this.printToLocalPrinter(tableNumber, printMode);
                    } else {
                        await window.cashierSystem.printInvoice(tableNumber, printMode);
                    }
                    
                    // تحديث الإحصائيات
                    this.incrementDailyCount();
                    const updatedSettings = this.getSettings();
                    updatedSettings.lastPrint = new Date().toISOString();
                    localStorage.setItem('vooro_print_settings', JSON.stringify(updatedSettings));
                    this.updateStatus();
                    
                    this.showSuccess(`✅ تم طباعة الفاتورة بنجاح (${this.getModeText(printMode)})`);
                    
                } catch (error) {
                    console.error('خطأ في الطباعة:', error);
                    this.showError('فشل في عملية الطباعة');
                }
            },
            
            // طباعة مباشرة على الطابعة المحلية
            async printToLocalPrinter(tableNumber, mode) {
                const settings = this.getSettings();
                const printer = this.availablePrinters.find(p => p.id === settings.selectedPrinter);
                
                if (!printer) {
                    throw new Error('الطابعة المحددة غير متاحة');
                }
                
                console.log(`🖨️ طباعة على الطابعة المحلية: ${printer.name}`);
                
                // في الواقع، هذا سيتطلب Web Print API أو Chrome extension
                // هنا سنستخدم window.print() مع إعدادات مخصصة
                if (settings.skipPrintDialog) {
                    // محاولة الطباعة بدون نوافذ
                    await this.silentPrint(tableNumber, mode);
                } else {
                    // استخدام نظام الطباعة العادي
                    await window.cashierSystem.printInvoice(tableNumber, mode);
                }
            },
            
            // طباعة صامتة (بدون نوافذ)
            async silentPrint(tableNumber, mode) {
                try {
                    console.log('🤫 محاولة الطباعة الصامتة...');
                    // هذا مثال - في الواقع يحتاج لـ Chrome extensions أو Web Print API
                    await window.cashierSystem.printInvoice(tableNumber, mode);
                } catch (error) {
                    console.warn('فشل في الطباعة الصامتة، استخدام الطريقة العادية');
                    await window.cashierSystem.printInvoice(tableNumber, mode);
                }
            },
            
            // طباعة آخر فاتورة
            async printLastOrder() {
                if (!this.lastOrderData) {
                    this.showError('لا توجد فاتورة سابقة للطباعة');
                    return;
                }
                
                try {
                    await this.executePrintWithSettings(
                        this.lastOrderData.table_number
                    );
                } catch (error) {
                    this.showError('فشل في طباعة آخر فاتورة');
                    console.error('Print last order error:', error);
                }
            },
            
            // اختبار الطابعة
            async testPrint() {
                const settings = this.getSettings();
                
                try {
                    const testContent = `
                        <div style="direction: rtl; text-align: center; font-family: Arial;">
                            <h2>🧪 اختبار الطابعة</h2>
                            <p>التاريخ والوقت: ${new Date().toLocaleString('ar-EG')}</p>
                            <p>نوع الطابعة: ${settings.printerType || 'المتصفح'}</p>
                            <p>الطابعة المحددة: ${settings.selectedPrinter || 'الافتراضية'}</p>
                            <hr>
                            <p>إذا ظهر هذا النص بشكل صحيح، فإن الطابعة تعمل بنجاح! ✅</p>
                        </div>
                    `;
                    
                    const printWindow = window.open('', '_blank');
                    printWindow.document.write(`
                        <html>
                            <head>
                                <title>اختبار الطابعة</title>
                                <style>
                                    body { font-family: Arial; margin: 20px; }
                                    @media print { body { margin: 10px; } }
                                </style>
                            </head>
                            <body onload="window.print(); window.close();">
                                ${testContent}
                            </body>
                        </html>
                    `);
                    printWindow.document.close();
                    
                    this.showSuccess('✅ تم إرسال اختبار الطابعة');
                    
                } catch (error) {
                    this.showError('فشل في اختبار الطابعة');
                    console.error('Test print error:', error);
                }
            },
            
            // حفظ كإعدادات عامة
            saveAsGlobal() {
                this.saveSettings();
                this.showSuccess('💾 تم حفظ الإعدادات كإعدادات عامة دائمة');
            },
            
            // تصدير الإعدادات
            exportSettings() {
                try {
                    const settings = this.getSettings();
                    const exportData = {
                        ...settings,
                        exportDate: new Date().toISOString(),
                        version: '1.0'
                    };
                    
                    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
                        type: 'application/json'
                    });
                    
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `vooro-print-settings-${new Date().getTime()}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    
                    this.showSuccess('📤 تم تصدير الإعدادات بنجاح');
                    
                } catch (error) {
                    this.showError('فشل في تصدير الإعدادات');
                    console.error('Export error:', error);
                }
            },
            
            resetSettings() {
                localStorage.removeItem('vooro_print_settings');
                this.loadSettings();
                this.updateStatus();
                this.showSuccess('✅ تم إعادة تعيين جميع الإعدادات');
            },
            
            // Helper functions
            getElementValue(id) {
                const element = document.getElementById(id);
                return element ? element.value : '';
            },
            
            getElementChecked(id) {
                const element = document.getElementById(id);
                return element ? element.checked : false;
            },
            
            setElementValue(id, value) {
                const element = document.getElementById(id);
                if (element) element.value = value;
            },
            
            setElementChecked(id, checked) {
                const element = document.getElementById(id);
                if (element) element.checked = checked;
            },
            
            showSuccess(message) {
                // استخدام نظام الإشعارات الموجود
                if (window.cashierSystem?.showSuccess) {
                    window.cashierSystem.showSuccess(message);
                } else {
                    console.log('✅', message);
                }
            },
            
            showError(message) {
                // استخدام نظام الإشعارات الموجود
                if (window.cashierSystem?.showError) {
                    window.cashierSystem.showError(message);
                } else {
                    console.error('❌', message);
                }
            }
        };
        
        // تهيئة نظام الكاشير سيتم من HTML بعد المصادقة
        console.log('✅ تم تحميل CashierSystem class - في انتظار إنشاء instance');
        
        // إيقاف التحديث التلقائي عند إغلاق الصفحة
        window.addEventListener('beforeunload', () => {
            if (window.cashierSystem && window.cashierSystem.stopAutoRefresh) {
                window.cashierSystem.stopAutoRefresh();
            }
        });

        // تهيئة مدير إعدادات الطباعة
        if (window.printSettingsManager) {
            window.printSettingsManager.init();
        }
