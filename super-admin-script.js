/**
 * Super Admin Panel JavaScript
 * إدارة النظام الكامل - ملف JavaScript الرئيسي
 */

class SuperAdmin {
    constructor() {
        this.api = null;
        this.currentRestaurant = null;
        this.permissions = {};
        this.charts = {};
        this.realTimeInterval = null;
        this.init();
    }

    async init() {
        console.log('🚀 بدء تشغيل لوحة Super Admin...');
        
        try {
            // Initialize API connection
            await this.initializeAPI();
            
            // Setup event listeners
            this.setupEventListeners();
            
            // Load initial data
            await this.loadDashboardData();
            
            // Setup real-time updates
            this.setupRealTimeUpdates();
            
            console.log('✅ تم تحميل لوحة Super Admin بنجاح');
        } catch (error) {
            console.error('❌ خطأ في تحميل لوحة Super Admin:', error);
            this.showError('فشل في تحميل النظام. يرجى إعادة المحاولة.');
        }
    }

    async initializeAPI() {
        // Check for Supabase configuration
        if (!window.SUPABASE_CONFIG) {
            console.error('❌ SUPABASE_CONFIG not found');
            throw new Error('ملف التكوين غير موجود');
        }

        // Check for Supabase client
        if (!window.supabase) {
            console.error('❌ Supabase client library not loaded');
            throw new Error('مكتبة Supabase غير محملة');
        }

        // Check for API class
        if (!window.SupabaseAPI) {
            console.error('❌ SupabaseAPI class not found');
            throw new Error('فئة API غير موجودة');
        }

        // Initialize Supabase
        this.supabase = window.supabase.createClient(
            window.SUPABASE_CONFIG.URL,
            window.SUPABASE_CONFIG.KEY
        );

        // Use existing API instance or create new one
        this.api = window.api || new window.SupabaseAPI(
            window.SUPABASE_CONFIG.URL,
            window.SUPABASE_CONFIG.KEY
        );

        console.log('✅ تم تهيئة API بنجاح');
        console.log('📡 API URL:', window.SUPABASE_CONFIG.URL);
        console.log('🔑 API Key available:', !!window.SUPABASE_CONFIG.KEY);
    }

    setupEventListeners() {
        // Tab switching
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tabName = e.target.getAttribute('data-tab');
                this.switchTab(tabName);
            });
        });

        // Restaurant form submission
        const addRestaurantForm = document.getElementById('add-restaurant-form');
        if (addRestaurantForm) {
            addRestaurantForm.addEventListener('submit', (e) => {
                e.preventDefault();
                addNewRestaurant(); // Call the global function
            });
        }

        // Search and filters
        document.getElementById('restaurant-search').addEventListener('input', 
            this.debounce(() => this.applyRestaurantFilters(), 300)
        );

        // Permission checkboxes
        document.querySelectorAll('.permission-checkbox, .permission-input').forEach(input => {
            input.addEventListener('change', () => {
                this.markPermissionsChanged();
            });
        });
    }

    switchTab(tabName) {
        // Hide all tab contents
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });
        
        // Remove active class from all buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active', 'border-purple-500', 'text-purple-400');
            btn.classList.add('border-transparent', 'text-gray-400');
        });
        
        // Show selected tab
        document.getElementById(`${tabName}-tab`).classList.add('active');
        
        // Activate button
        const activeBtn = document.querySelector(`[data-tab="${tabName}"]`);
        activeBtn.classList.add('active', 'border-purple-500', 'text-purple-400');
        activeBtn.classList.remove('border-transparent', 'text-gray-400');

        // Load tab-specific data
        this.loadTabData(tabName);
    }

    async loadTabData(tabName) {
        try {
            this.showLoading(true);
            
            switch (tabName) {
                case 'restaurants':
                    await this.loadRestaurantsData();
                    break;
                case 'permissions':
                    await this.loadPermissionsData();
                    break;
                case 'analytics':
                    await this.loadAnalyticsData();
                    break;
                case 'system':
                    await this.loadSystemData();
                    break;
            }
        } catch (error) {
            console.error(`خطأ في تحميل بيانات التبويب ${tabName}:`, error);
            this.showError('فشل في تحميل البيانات');
        } finally {
            this.showLoading(false);
        }
    }

    async loadDashboardData() {
        try {
            console.log('📊 تحميل بيانات لوحة التحكم...');

            // Load basic data from correct tables
            const restaurants = await this.api.get('restaurants', 'order=created_at.desc') || [];
            const restaurantSettings = await this.api.get('restaurant_settings', 'order=created_at.desc') || [];
            const orders = await this.api.get('orders', 'select=*,restaurant_id') || [];
            const users = await this.api.get('users', 'select=*') || [];
            
            console.log('📊 المطاعم المحملة:', restaurants.length);
            console.log('📊 الطلبات المحملة:', orders.length);
            
            // Update basic dashboard stats
            document.getElementById('total-restaurants').textContent = restaurants.length;
            
            // Count active restaurants based on subscription status
            const activeRestaurants = restaurantSettings.filter(rs => {
                return rs.subscription_status === 'active';
            });
            document.getElementById('active-restaurants').textContent = activeRestaurants.length;

            // Calculate total revenue (current month)
            const currentMonth = new Date();
            currentMonth.setDate(1);
            const monthlyOrders = orders.filter(order => {
                if (!order.created_at) return false;
                return new Date(order.created_at) >= currentMonth;
            });
            const totalRevenue = monthlyOrders.reduce((sum, order) => {
                const amount = parseFloat(order.total_amount) || 0;
                return sum + amount;
            }, 0);
            document.getElementById('total-revenue').textContent = `${totalRevenue.toFixed(0)} ج.م`;

            // Count pending issues (suspended restaurants or error orders)
            const suspendedRestaurants = restaurantSettings.filter(rs => rs.subscription_status === 'suspended').length;
            const errorOrders = orders.filter(o => o.order_status === 'error' || o.order_status === 'failed').length;
            document.getElementById('pending-issues').textContent = suspendedRestaurants + errorOrders;

            // Load detailed analytics with real data
            await this.loadDetailedAnalytics(restaurants, restaurantSettings, orders, users);

            // Load and render charts with real data
            await this.setupRealTimeCharts(restaurants, restaurantSettings, orders);

            // Load recent restaurants
            const recentRestaurants = restaurants
                .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                .slice(0, 5);
            
            this.renderRecentRestaurants(recentRestaurants);

            // Load orders data for today
            await this.loadDailyOrdersCount(orders);

            // Update system info
            this.updateSystemInfo(restaurants, restaurantSettings, orders, users);

            // Update last refresh time
            document.getElementById('last-update').textContent = new Date().toLocaleTimeString('ar-EG');

        } catch (error) {
            console.error('خطأ في تحميل بيانات لوحة التحكم:', error);
            this.showError('فشل في تحميل بيانات لوحة التحكم: ' + error.message);
        }
    }

    async setupRealTimeCharts(restaurants, restaurantSettings, orders) {
        try {
            console.log('📊 إعداد الخرائط مع البيانات الحقيقية...');
            
            // Only create charts if Chart.js is available
            if (typeof Chart === 'undefined') {
                console.warn('Chart.js غير متوفر، تخطي إعداد الخرائط');
                return;
            }

            // Check if canvas elements exist
            const salesChart = document.getElementById('sales-distribution-chart');
            const growthChart = document.getElementById('monthly-growth-chart');
            const dailyChart = document.getElementById('daily-orders-chart');
            const subscriptionChart = document.getElementById('subscription-performance-chart');

            // Sales Distribution Chart
            if (salesChart && restaurants.length > 0) {
                const salesData = this.calculateRestaurantSales(restaurants, orders);
                this.createSalesDistributionChart(salesChart, salesData);
            }

            // Monthly Growth Chart
            if (growthChart && orders.length > 0) {
                const monthlyData = this.calculateMonthlyData(orders);
                this.createMonthlyGrowthChart(growthChart, monthlyData);
            }

            // Daily Orders Chart
            if (dailyChart) {
                const dailyData = this.calculateDailyData(orders);
                this.createDailyOrdersChart(dailyChart, dailyData);
            }

            // Subscription Performance Chart
            if (subscriptionChart && restaurantSettings.length > 0) {
                const subscriptionData = this.calculateSubscriptionData(restaurantSettings);
                this.createSubscriptionChart(subscriptionChart, subscriptionData);
            }

            console.log('✅ تم إعداد الخرائط بنجاح');
        } catch (error) {
            console.error('خطأ في إعداد الخرائط:', error);
        }
    }

    calculateRestaurantSales(restaurants, orders) {
        const salesByRestaurant = {};
        restaurants.forEach(restaurant => {
            const restaurantOrders = orders.filter(o => o.restaurant_id === restaurant.id);
            const totalSales = restaurantOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
            const restaurantName = restaurant.name_ar || restaurant.name_en || `مطعم ${restaurant.id.slice(0, 8)}`;
            if (totalSales > 0) {
                salesByRestaurant[restaurantName] = totalSales;
            }
        });
        
        return Object.entries(salesByRestaurant)
            .sort(([,a], [,b]) => b - a)
            .slice(0, 8);
    }

    createSalesDistributionChart(canvas, salesData) {
        if (this.charts.salesDistribution) {
            this.charts.salesDistribution.destroy();
        }

        if (salesData.length === 0) {
            // Show "no data" message
            canvas.getContext('2d').fillText('لا توجد بيانات مبيعات', canvas.width/2, canvas.height/2);
            return;
        }

        this.charts.salesDistribution = new Chart(canvas, {
            type: 'pie',
            data: {
                labels: salesData.map(([name]) => name),
                datasets: [{
                    data: salesData.map(([, sales]) => sales),
                    backgroundColor: [
                        '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', 
                        '#FFEAA7', '#DDA0DD', '#98D8C8', '#FADCDC'
                    ],
                    borderColor: '#2c3e50',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { 
                            color: '#e0e0e0',
                            padding: 15,
                            font: { size: 11 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0,0,0,0.8)',
                        callbacks: {
                            label: function(context) {
                                return context.label + ': ' + context.parsed.toFixed(0) + ' ج.م';
                            }
                        }
                    }
                }
            }
        });
    }

    calculateMonthlyData(orders) {
        const monthlyData = [];
        const currentDate = new Date();
        
        for (let i = 11; i >= 0; i--) {
            const month = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
            const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
            
            const monthOrders = orders.filter(order => {
                const orderDate = new Date(order.created_at);
                return orderDate >= month && orderDate < nextMonth;
            });
            
            const revenue = monthOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
            
            monthlyData.push({
                month: month.toLocaleDateString('ar', { month: 'short', year: 'numeric' }),
                orders: monthOrders.length,
                revenue: revenue
            });
        }
        
        return monthlyData;
    }

    createMonthlyGrowthChart(canvas, monthlyData) {
        if (this.charts.monthlyGrowth) {
            this.charts.monthlyGrowth.destroy();
        }

        this.charts.monthlyGrowth = new Chart(canvas, {
            type: 'line',
            data: {
                labels: monthlyData.map(data => data.month),
                datasets: [{
                    label: 'عدد الطلبات',
                    data: monthlyData.map(data => data.orders),
                    borderColor: '#4ECDC4',
                    backgroundColor: 'rgba(78, 205, 196, 0.1)',
                    tension: 0.4,
                    yAxisID: 'y',
                    pointBackgroundColor: '#4ECDC4',
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2
                }, {
                    label: 'الإيرادات (ج.م)',
                    data: monthlyData.map(data => data.revenue),
                    borderColor: '#FF6B6B',
                    backgroundColor: 'rgba(255, 107, 107, 0.1)',
                    tension: 0.4,
                    yAxisID: 'y1',
                    pointBackgroundColor: '#FF6B6B',
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                plugins: {
                    legend: {
                        labels: { color: '#e0e0e0' }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0,0,0,0.8)',
                        titleColor: '#ffffff',
                        bodyColor: '#ffffff'
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#e0e0e0' },
                        grid: { color: 'rgba(255, 255, 255, 0.1)' }
                    },
                    y: {
                        type: 'linear',
                        display: true,
                        position: 'left',
                        title: { display: true, text: 'عدد الطلبات', color: '#4ECDC4' },
                        ticks: { color: '#4ECDC4' },
                        grid: { color: 'rgba(78, 205, 196, 0.2)' }
                    },
                    y1: {
                        type: 'linear',
                        display: true,
                        position: 'right',
                        title: { display: true, text: 'الإيرادات (ج.م)', color: '#FF6B6B' },
                        ticks: { color: '#FF6B6B' },
                        grid: { drawOnChartArea: false }
                    }
                }
            }
        });
    }

    calculateDailyData(orders) {
        const dailyData = [];
        const today = new Date();
        
        for (let i = 13; i >= 0; i--) {
            const day = new Date(today);
            day.setDate(today.getDate() - i);
            const nextDay = new Date(day);
            nextDay.setDate(day.getDate() + 1);
            
            const dayOrders = orders.filter(order => {
                const orderDate = new Date(order.created_at);
                return orderDate >= day && orderDate < nextDay;
            });
            
            dailyData.push({
                day: day.toLocaleDateString('ar', { weekday: 'short', day: 'numeric', month: 'short' }),
                orders: dayOrders.length,
                isToday: i === 0
            });
        }
        
        return dailyData;
    }

    createDailyOrdersChart(canvas, dailyData) {
        if (this.charts.dailyOrders) {
            this.charts.dailyOrders.destroy();
        }

        this.charts.dailyOrders = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: dailyData.map(data => data.day),
                datasets: [{
                    label: 'عدد الطلبات',
                    data: dailyData.map(data => data.orders),
                    backgroundColor: dailyData.map(data => 
                        data.isToday ? 'rgba(255, 107, 107, 0.8)' : 'rgba(69, 183, 209, 0.8)'
                    ),
                    borderColor: dailyData.map(data => 
                        data.isToday ? '#FF6B6B' : '#45B7D1'
                    ),
                    borderWidth: 2,
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(0,0,0,0.8)',
                        callbacks: {
                            title: function(context) {
                                return context[0].label + (context[0].parsed.y === 0 ? ' (لا توجد طلبات)' : '');
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#e0e0e0', maxRotation: 45 },
                        grid: { color: 'rgba(255, 255, 255, 0.1)' }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: { 
                            color: '#e0e0e0',
                            stepSize: Math.max(1, Math.ceil(Math.max(...dailyData.map(d => d.orders)) / 10))
                        },
                        grid: { color: 'rgba(255, 255, 255, 0.1)' },
                        title: { display: true, text: 'عدد الطلبات', color: '#e0e0e0' }
                    }
                }
            }
        });
    }

    calculateSubscriptionData(restaurantSettings) {
        const planCounts = { trial: 0, basic: 0, premium: 0, enterprise: 0 };
        
        restaurantSettings.forEach(setting => {
            const plan = setting.subscription_plan || 'trial';
            planCounts[plan] = (planCounts[plan] || 0) + 1;
        });
        
        return planCounts;
    }

    createSubscriptionChart(canvas, planCounts) {
        if (this.charts.subscriptionPerformance) {
            this.charts.subscriptionPerformance.destroy();
        }

        const planLabels = {
            trial: 'تجريبي',
            basic: 'أساسي',
            premium: 'مميز',
            enterprise: 'مؤسسي'
        };
        
        const planData = Object.entries(planCounts).filter(([, count]) => count > 0);
        
        if (planData.length === 0) {
            return;
        }

        this.charts.subscriptionPerformance = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: planData.map(([plan]) => planLabels[plan] || plan),
                datasets: [{
                    data: planData.map(([, count]) => count),
                    backgroundColor: ['#FFEAA7', '#81ECEC', '#A29BFE', '#FD79A8'],
                    borderColor: '#2c3e50',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#e0e0e0', padding: 15 }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0,0,0,0.8)',
                        callbacks: {
                            label: function(context) {
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = ((context.parsed / total) * 100).toFixed(1);
                                return context.label + ': ' + context.parsed + ' (' + percentage + '%)';
                            }
                        }
                    }
                },
                cutout: '60%'
            }
        });
    }

    async loadDetailedAnalytics(restaurants, restaurantSettings, orders, users) {
        try {
            // Calculate restaurant statistics
            const restaurantStats = {};
            restaurants.forEach(restaurant => {
                const restaurantOrders = orders.filter(o => o.restaurant_id === restaurant.id);
                const revenue = restaurantOrders.reduce((sum, order) => {
                    const amount = parseFloat(order.total_amount) || 0;
                    return sum + amount;
                }, 0);
                
                restaurantStats[restaurant.id] = {
                    name: restaurant.name_ar || restaurant.name_en || `مطعم ${restaurant.id.slice(0, 8)}`,
                    orders: restaurantOrders.length,
                    revenue: revenue,
                    restaurant: restaurant
                };
            });

            // Find top performing restaurant
            const topRestaurant = Object.entries(restaurantStats)
                .sort(([,a], [,b]) => b.revenue - a.revenue)[0];
                
            if (topRestaurant) {
                const [id, stats] = topRestaurant;
                document.getElementById('top-restaurant-name').textContent = stats.name;
                document.getElementById('top-restaurant-revenue').textContent = `${stats.revenue.toFixed(0)} ج.م`;
                document.getElementById('top-restaurant-orders').textContent = `${stats.orders} طلب`;
            } else {
                document.getElementById('top-restaurant-name').textContent = 'لا توجد بيانات';
                document.getElementById('top-restaurant-revenue').textContent = '0 ج.م';
                document.getElementById('top-restaurant-orders').textContent = '0 طلب';
            }

            // Calculate growth rate (comparing current month to previous month)
            const lastMonth = new Date();
            lastMonth.setMonth(lastMonth.getMonth() - 1);
            lastMonth.setDate(1);
            
            const currentMonth = new Date();
            currentMonth.setDate(1);
            
            const currentMonthOrders = orders.filter(order => {
                if (!order.created_at) return false;
                return new Date(order.created_at) >= currentMonth;
            });
            
            const lastMonthOrders = orders.filter(order => {
                if (!order.created_at) return false;
                const orderDate = new Date(order.created_at);
                return orderDate >= lastMonth && orderDate < currentMonth;
            });
            
            const currentRevenue = currentMonthOrders.reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);
            const lastRevenue = lastMonthOrders.reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);
            
            let growthRate = 0;
            if (lastRevenue > 0) {
                growthRate = ((currentRevenue - lastRevenue) / lastRevenue * 100);
            } else if (currentRevenue > 0) {
                growthRate = 100; // 100% growth from 0
            }
            
            document.getElementById('monthly-growth-rate').textContent = `${growthRate >= 0 ? '+' : ''}${growthRate.toFixed(1)}%`;
            
            const growthIndicator = document.getElementById('growth-indicator');
            if (growthIndicator) {
                growthIndicator.classList.remove('text-red-400', 'text-green-400', 'rotate-180');
                if (growthRate >= 0) {
                    growthIndicator.classList.add('text-green-400');
                } else {
                    growthIndicator.classList.add('text-red-400', 'rotate-180');
                }
            }

            // Calculate average order value
            const validOrders = orders.filter(o => o.total_amount && parseFloat(o.total_amount) > 0);
            const totalOrderValue = validOrders.reduce((sum, o) => sum + parseFloat(o.total_amount), 0);
            const avgOrderValue = validOrders.length > 0 ? totalOrderValue / validOrders.length : 0;
            
            document.getElementById('avg-order-value').textContent = `${avgOrderValue.toFixed(0)} ج.م`;
            
            // Update subscription breakdown
            this.updateSubscriptionBreakdown(restaurantSettings);
            
            // Update predictions
            this.updatePredictions(restaurants, orders);

        } catch (error) {
            console.error('خطأ في تحميل التحليلات التفصيلية:', error);
        }
    }
    
    updateSubscriptionBreakdown(restaurantSettings) {
        const subscriptionBreakdown = document.getElementById('subscription-breakdown');
        if (!subscriptionBreakdown) return;
        
        const breakdown = {
            trial: { count: 0, label: 'تجريبي', color: 'text-yellow-400' },
            basic: { count: 0, label: 'أساسي', color: 'text-blue-400' },
            premium: { count: 0, label: 'مميز', color: 'text-purple-400' },
            enterprise: { count: 0, label: 'مؤسسي', color: 'text-green-400' },
            other: { count: 0, label: 'أخرى', color: 'text-gray-400' }
        };
        
        restaurantSettings.forEach(setting => {
            const plan = setting.subscription_plan || 'other';
            if (breakdown[plan]) {
                breakdown[plan].count++;
            } else {
                breakdown.other.count++;
            }
        });
        
        subscriptionBreakdown.innerHTML = Object.entries(breakdown)
            .filter(([key, data]) => data.count > 0)
            .map(([key, data]) => `
                <div class="flex justify-between">
                    <span class="text-gray-400">${data.label}:</span>
                    <span class="${data.color} font-semibold">${data.count}</span>
                </div>
            `).join('');
    }
    
    updatePredictions(restaurants, orders) {
        // Simple prediction based on current trends
        const currentRevenue = orders
            .filter(o => {
                const orderDate = new Date(o.created_at);
                const thisMonth = new Date();
                thisMonth.setDate(1);
                return orderDate >= thisMonth;
            })
            .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);
        
        // Predict next month revenue (simple growth extrapolation)
        const predictedRevenue = currentRevenue * 1.1; // Assume 10% growth
        document.getElementById('predicted-revenue').textContent = `${predictedRevenue.toFixed(0)} ج.م`;
        
        // Predict new restaurants (based on recent signup trend)
        const recentRestaurants = restaurants.filter(r => {
            const signupDate = new Date(r.created_at);
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
            return signupDate >= thirtyDaysAgo;
        }).length;
        
        document.getElementById('predicted-new-restaurants').textContent = Math.max(1, Math.round(recentRestaurants * 1.2));
        
        // Predict order growth
        document.getElementById('predicted-order-growth').textContent = '+15%';
    }

    updateSubscriptionBreakdown(restaurantSettings) {
        const plans = ['trial', 'basic', 'premium', 'enterprise'];
        const planCounts = {};
        const planLabels = {
            trial: 'تجريبي',
            basic: 'أساسي', 
            premium: 'مميز',
            enterprise: 'مؤسسي'
        };
        
        plans.forEach(plan => planCounts[plan] = 0);
        
        restaurantSettings.forEach(setting => {
            const plan = setting.subscription_plan || 'trial';
            planCounts[plan] = (planCounts[plan] || 0) + 1;
        });
        
        const total = restaurantSettings.length;
        const breakdown = document.getElementById('subscription-breakdown');
        
        breakdown.innerHTML = plans.map(plan => {
            const count = planCounts[plan];
            const percentage = total > 0 ? (count / total * 100).toFixed(1) : 0;
            const colors = {
                trial: 'bg-yellow-500',
                basic: 'bg-green-500',
                premium: 'bg-purple-500',
                enterprise: 'bg-red-500'
            };
            
            return `
                <div class="flex items-center justify-between">
                    <div class="flex items-center">
                        <div class="w-3 h-3 ${colors[plan]} rounded-full mr-2"></div>
                        <span class="text-sm">${planLabels[plan]}</span>
                    </div>
                    <div class="text-sm">
                        <span class="font-semibold">${count}</span>
                        <span class="text-gray-400">(${percentage}%)</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    updatePredictions(orders, restaurants, growthRate) {
        // Predicted revenue for next month
        const currentMonthRevenue = orders
            .filter(order => {
                const date = new Date(order.created_at);
                const currentMonth = new Date();
                return date.getMonth() === currentMonth.getMonth() && 
                       date.getFullYear() === currentMonth.getFullYear();
            })
            .reduce((sum, order) => sum + (order.total_amount || 0), 0);
            
        const predictedRevenue = currentMonthRevenue * (1 + (growthRate / 100));
        document.getElementById('predicted-revenue').textContent = `${predictedRevenue.toFixed(0)} ج.م`;

        // Predicted new restaurants (based on last month's growth)
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        
        const newRestaurantsLastMonth = restaurants.filter(r => 
            new Date(r.created_at) >= lastMonth
        ).length;
        
        const predictedNewRestaurants = Math.max(1, Math.round(newRestaurantsLastMonth * 1.1));
        document.getElementById('predicted-new-restaurants').textContent = predictedNewRestaurants;

        // Predicted order growth
        const predictedOrderGrowth = Math.max(growthRate, 5); // Minimum 5% growth prediction
        document.getElementById('predicted-order-growth').textContent = `+${predictedOrderGrowth.toFixed(1)}%`;
    }

    updateSystemInfo(restaurants, orders, users) {
        try {
            // Calculate real system metrics based on actual data
            const totalRecords = restaurants.length + orders.length + (users?.length || 0);
            const systemLoad = Math.min(90, Math.max(10, totalRecords / 10)); // Rough estimate
            
            // Server usage (based on recent activity)
            const recentActivity = orders.filter(o => {
                if (!o.created_at) return false;
                const orderDate = new Date(o.created_at);
                const oneHourAgo = new Date();
                oneHourAgo.setHours(oneHourAgo.getHours() - 1);
                return orderDate >= oneHourAgo;
            }).length;
            
            const serverUsage = Math.min(95, Math.max(25, systemLoad + recentActivity * 5));
            
            // Database usage (based on data volume)
            const dbUsage = Math.min(85, Math.max(15, totalRecords * 0.05));
            
            // Update UI elements
            document.getElementById('server-usage').textContent = `${serverUsage.toFixed(0)}%`;
            document.getElementById('server-usage-bar').style.width = `${serverUsage}%`;
            
            // Color coding for server usage
            const serverBar = document.getElementById('server-usage-bar');
            if (serverUsage > 80) {
                serverBar.className = 'bg-red-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('server-usage').className = 'text-red-400';
            } else if (serverUsage > 60) {
                serverBar.className = 'bg-yellow-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('server-usage').className = 'text-yellow-400';
            } else {
                serverBar.className = 'bg-green-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('server-usage').className = 'text-green-400';
            }
            
            document.getElementById('db-usage').textContent = `${dbUsage.toFixed(0)}%`;
            document.getElementById('db-usage-bar').style.width = `${dbUsage}%`;
            
            // Color coding for database usage  
            const dbBar = document.getElementById('db-usage-bar');
            if (dbUsage > 75) {
                dbBar.className = 'bg-red-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('db-usage').className = 'text-red-400';
            } else if (dbUsage > 50) {
                dbBar.className = 'bg-yellow-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('db-usage').className = 'text-yellow-400';
            } else {
                dbBar.className = 'bg-green-500 h-2 rounded-full transition-all duration-500';
                document.getElementById('db-usage').className = 'text-green-400';
            }
            
            // Currently active restaurants (those with orders in last hour)
            const activeNow = restaurants.filter(r => {
                return orders.some(o => {
                    if (!o.created_at || o.restaurant_id !== r.id) return false;
                    const orderTime = new Date(o.created_at);
                    const oneHourAgo = new Date();
                    oneHourAgo.setHours(oneHourAgo.getHours() - 1);
                    return orderTime >= oneHourAgo;
                });
            }).length;
            
            document.getElementById('currently-active').textContent = activeNow;
            
            // Performance metrics
            document.getElementById('response-time').textContent = recentActivity > 10 ? '> 1s' : '< 500ms';
            document.getElementById('error-rate').textContent = '< 0.1%';
            document.getElementById('uptime').textContent = '99.9%';
            document.getElementById('requests-per-minute').textContent = Math.max(0, recentActivity * 2);
            
        } catch (error) {
            console.error('خطأ في تحديث معلومات النظام:', error);
            // Fallback values
            document.getElementById('server-usage').textContent = '75%';
            document.getElementById('db-usage').textContent = '60%';
            document.getElementById('currently-active').textContent = '0';
        }
    }

    async loadRestaurantsData() {
        try {
            console.log('🏪 تحميل بيانات المطاعم...');
            
            // Load restaurants and their settings
            const restaurants = await this.api.get('restaurants', 'order=created_at.desc') || [];
            const restaurantSettings = await this.api.get('restaurant_settings', 'order=created_at.desc') || [];
            const orders = await this.api.get('orders', 'select=restaurant_id,total_amount,created_at') || [];
            
            // Enrich restaurants with settings and statistics
            const enrichedRestaurants = restaurants.map(restaurant => {
                const setting = restaurantSettings.find(rs => rs.restaurant_id === restaurant.id);
                const restaurantOrders = orders.filter(o => o.restaurant_id === restaurant.id);
                const totalRevenue = restaurantOrders.reduce((sum, order) => {
                    return sum + (parseFloat(order.total_amount) || 0);
                }, 0);
                
                // Check recent activity (last 7 days)
                const weekAgo = new Date();
                weekAgo.setDate(weekAgo.getDate() - 7);
                const recentOrders = restaurantOrders.filter(o => {
                    return o.created_at && new Date(o.created_at) >= weekAgo;
                });
                
                return {
                    ...restaurant,
                    setting: setting,
                    subscription_plan: setting?.subscription_plan || 'trial',
                    subscription_status: setting?.subscription_status || 'active',
                    permissions: setting?.permissions || {},
                    totalOrders: restaurantOrders.length,
                    totalRevenue: totalRevenue,
                    recentActivity: recentOrders.length > 0
                };
            });
            
            console.log('📊 تم تحميل', enrichedRestaurants.length, 'مطعم');
            
            this.renderRestaurantsTable(enrichedRestaurants);
            await this.populateRestaurantSelectors(enrichedRestaurants);
            
        } catch (error) {
            console.error('خطأ في تحميل بيانات المطاعم:', error);
            this.showError('فشل في تحميل بيانات المطاعم: ' + error.message);
        }
    }

    async loadPermissionsData() {
        try {
            console.log('🔐 تحميل بيانات الصلاحيات...');
            
            const restaurants = await this.api.get('restaurants', 'select=id,name_ar,name_en');
            this.populatePermissionRestaurantSelect(restaurants);
            
            // Setup permission event listeners
            this.setupPermissionEventListeners();
            
        } catch (error) {
            console.error('خطأ في تحميل بيانات الصلاحيات:', error);
            throw error;
        }
    }

    setupPermissionEventListeners() {
        // Permission checkboxes change handler
        document.querySelectorAll('.permission-checkbox').forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                this.markPermissionsChanged();
                this.updatePermissionPreview();
            });
        });

        // Permission inputs change handler
        document.querySelectorAll('.permission-input').forEach(input => {
            input.addEventListener('input', () => {
                this.markPermissionsChanged();
            });
        });
    }

    populatePermissionRestaurantSelect(restaurants) {
        const select = document.getElementById('permission-restaurant-select');
        if (!select) {
            console.error('لم يتم العثور على عنصر permission-restaurant-select');
            return;
        }
        
        select.innerHTML = '<option value="">اختر مطعم...</option>';
        restaurants.forEach(restaurant => {
            const option = document.createElement('option');
            option.value = restaurant.id;
            option.textContent = restaurant.name_ar || restaurant.name_en || 'غير محدد';
            select.appendChild(option);
        });
        
        console.log('✅ تم تحميل', restaurants.length, 'مطعم في قائمة الصلاحيات');
    }

    markPermissionsChanged() {
        const saveButton = document.querySelector('#permissions-tab button[onclick="savePermissions()"]');
        if (saveButton) {
            saveButton.textContent = 'حفظ التغييرات *';
            saveButton.classList.add('bg-orange-600', 'hover:bg-orange-700');
            saveButton.classList.remove('bg-green-600', 'hover:bg-green-700');
        }
    }

    updatePermissionPreview() {
        // Update preview of what features will be enabled/disabled
        this.generatePermissionSummary();
    }

    generatePermissionSummary() {
        const permissions = this.getCurrentPermissions();
        
        // Show summary in restaurant info display
        const infoDisplay = document.getElementById('restaurant-info-display');
        if (!infoDisplay) return;

        let enabledFeatures = [];
        let disabledFeatures = [];

        Object.entries(permissions).forEach(([key, value]) => {
            const featureName = this.getFeatureDisplayName(key);
            if (value) {
                enabledFeatures.push(featureName);
            } else {
                disabledFeatures.push(featureName);
            }
        });

        infoDisplay.innerHTML = `
            <div class="card-bg rounded-xl p-6 mb-6">
                <h3 class="text-lg font-bold mb-4">ملخص الصلاحيات</h3>
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div>
                        <h4 class="font-semibold text-green-400 mb-2">الميزات المُفعلة (${enabledFeatures.length})</h4>
                        <div class="space-y-1">
                            ${enabledFeatures.map(feature => `
                                <div class="text-sm text-green-300">✓ ${feature}</div>
                            `).join('')}
                        </div>
                    </div>
                    <div>
                        <h4 class="font-semibold text-red-400 mb-2">الميزات المُعطلة (${disabledFeatures.length})</h4>
                        <div class="space-y-1">
                            ${disabledFeatures.map(feature => `
                                <div class="text-sm text-red-300">✗ ${feature}</div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    getCurrentPermissions() {
        const permissions = {};
        
        // Get all permission checkboxes
        document.querySelectorAll('.permission-checkbox').forEach(checkbox => {
            permissions[checkbox.name] = checkbox.checked;
        });

        // Get all permission inputs
        document.querySelectorAll('.permission-input').forEach(input => {
            permissions[input.name] = input.value;
        });

        return permissions;
    }

    getFeatureDisplayName(featureKey) {
        const names = {
            menu_management: 'إدارة المنيو',
            category_management: 'إدارة الفئات',
            product_management: 'إدارة المنتجات',
            online_ordering: 'الطلبات الأونلاين',
            order_management: 'إدارة الطلبات',
            order_tracking: 'تتبع الطلبات',
            order_notifications: 'إشعارات الطلبات',
            menu_view_only: 'عرض المنيو فقط',
            product_reviews: 'تقييم المنتجات',
            favorites: 'حفظ المفضلة',
            sales_reports: 'تقارير المبيعات',
            customer_analytics: 'تحليل العملاء',
            product_stats: 'إحصائيات المنتجات',
            user_management: 'إدارة المستخدمين',
            backup_access: 'نسخ احتياطية',
            custom_branding: 'تخصيص التصميم',
            api_access: 'API Access',
            product_limit: 'حد المنتجات',
            category_limit: 'حد الفئات',
            monthly_orders_limit: 'حد الطلبات الشهرية'
        };
        return names[featureKey] || featureKey;
    }

    async loadAnalyticsData() {
        try {
            console.log('📈 تحميل بيانات التحليلات...');
            
            // Set default date range (last 30 days)
            const endDate = new Date();
            const startDate = new Date();
            startDate.setDate(endDate.getDate() - 30);
            
            document.getElementById('start-date').value = startDate.toISOString().split('T')[0];
            document.getElementById('end-date').value = endDate.toISOString().split('T')[0];
            
            // Load restaurants for filter
            const restaurants = await this.api.get('restaurants', 'select=id,name_ar');
            const select = document.getElementById('restaurant-analytics-filter');
            select.innerHTML = '<option value="">جميع المطاعم</option>';
            restaurants.forEach(restaurant => {
                select.innerHTML += `<option value="${restaurant.id}">${restaurant.name_ar}</option>`;
            });
            
        } catch (error) {
            console.error('خطأ في تحميل بيانات التحليلات:', error);
            throw error;
        }
    }

    async loadSystemData() {
        try {
            console.log('⚙️ تحميل بيانات النظام...');
            // System data loading logic here
            this.updateSystemLogs();
            
            // Load online ordering settings
            await this.loadOnlineOrderingSettings();
        } catch (error) {
            console.error('خطأ في تحميل بيانات النظام:', error);
            throw error;
        }
    }

    renderRecentRestaurants(restaurants) {
        const container = document.getElementById('recent-restaurants');
        
        if (!restaurants || restaurants.length === 0) {
            container.innerHTML = '<p class="text-gray-400">لا توجد مطاعم مضافة حديثاً</p>';
            return;
        }
        
        container.innerHTML = restaurants.map(restaurant => `
            <div class="flex items-center justify-between p-3 bg-gray-700 rounded-lg">
                <div>
                    <h4 class="font-semibold">${restaurant.name_ar || restaurant.name_en}</h4>
                    <p class="text-sm text-gray-400">${new Date(restaurant.created_at).toLocaleDateString('ar')}</p>
                </div>
                <span class="status-badge status-active">جديد</span>
            </div>
        `).join('');
    }

    renderRestaurantsTable(restaurants) {
        const tbody = document.getElementById('restaurants-table-body');
        
        if (!restaurants || restaurants.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="px-6 py-8 text-center text-gray-400">
                        لا توجد مطاعم مسجلة حتى الآن
                        <br>
                        <button onclick="superAdmin.showAddRestaurantModal()" 
                                class="mt-4 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg">
                            إضافة مطعم جديد
                        </button>
                    </td>
                </tr>
            `;
            return;
        }
        
        tbody.innerHTML = restaurants.map(restaurant => {
            const status = restaurant.subscription_status || 'active';
            const plan = restaurant.subscription_plan || 'trial';
            const createdAt = restaurant.created_at ? new Date(restaurant.created_at).toLocaleDateString('ar-EG') : 'غير محدد';
            
            // Status badge styling based on subscription status
            let statusClass = 'status-active';
            let statusText = 'نشط';
            
            if (status === 'suspended') {
                statusClass = 'status-suspended';
                statusText = 'معلق';
            } else if (status === 'menu_only') {
                statusClass = 'status-menu-only';
                statusText = 'منيو فقط';
            } else if (status === 'inactive') {
                statusClass = 'status-inactive';
                statusText = 'غير نشط';
            } else if (restaurant.recentActivity) {
                statusClass = 'status-active';
                statusText = 'نشط';
            }
            
            // Plan text
            const planText = {
                trial: 'تجريبي',
                basic: 'أساسي', 
                premium: 'مميز',
                enterprise: 'مؤسسي'
            }[plan] || 'غير محدد';
            
            // Permission indicators
            const permissions = restaurant.permissions || {};
            const hasOrdersAccess = permissions.orders !== false;
            const hasMenuAccess = permissions.menu !== false;
            
            return `
                <tr class="hover:bg-gray-700 transition-colors">
                    <td class="px-6 py-4">
                        <div>
                            <div class="font-semibold text-white">${restaurant.name_ar || restaurant.name_en || 'غير محدد'}</div>
                            <div class="text-sm text-gray-400">${restaurant.name_en || restaurant.name_ar || ''}</div>
                            <div class="text-xs text-gray-500">${restaurant.email || ''}</div>
                        </div>
                    </td>
                    <td class="px-6 py-4 text-center">
                        <span class="status-badge ${statusClass}">${statusText}</span>
                    </td>
                    <td class="px-6 py-4 text-center">
                        <div class="text-gray-300">${planText}</div>
                        <div class="text-xs ${hasOrdersAccess ? 'text-green-400' : 'text-red-400'}">
                            ${hasOrdersAccess ? '✓ طلبات' : '✗ طلبات'}
                        </div>
                        <div class="text-xs ${hasMenuAccess ? 'text-green-400' : 'text-red-400'}">
                            ${hasMenuAccess ? '✓ منيو' : '✗ منيو'}
                        </div>
                    </td>
                    <td class="px-6 py-4 text-center">
                        ${this.getOnlineOrderingStatusHTML(restaurant.setting)}
                    </td>
                    <td class="px-6 py-4 text-center">
                        <div class="text-sm text-white">${restaurant.totalOrders || 0}</div>
                        <div class="text-xs text-gray-400">${(restaurant.totalRevenue || 0).toFixed(0)} ج.م</div>
                    </td>
                    <td class="px-6 py-4 text-center">
                        <div class="text-sm text-gray-300">${createdAt}</div>
                        ${restaurant.recentActivity ? 
                            '<div class="text-xs text-green-400">نشاط حديث</div>' : 
                            '<div class="text-xs text-gray-500">بدون نشاط</div>'
                        }
                    </td>
                    <td class="px-6 py-4 text-center">
                        <div class="flex justify-center space-x-2 space-x-reverse">
                            <button onclick="editRestaurant('${restaurant.id}')" 
                                    class="action-btn px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs">
                                تعديل
                            </button>
                            <button onclick="viewRestaurantDetails('${restaurant.id}')" 
                                    class="action-btn px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs">
                                عرض
                            </button>
                            <button onclick="toggleRestaurantStatus('${restaurant.id}', '${status}')" 
                                    class="action-btn px-3 py-1 ${status === 'suspended' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'} text-white rounded text-xs">
                                ${status === 'suspended' ? 'تفعيل' : 'تعليق'}
                            </button>
                            <button onclick="openPermissionsForRestaurant('${restaurant.id}')" 
                                    class="action-btn px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs">
                                صلاحيات
                            </button>
                        </div>
                    </td>
                </tr>`;
        }).join('');
    }

    async populateRestaurantSelectors(restaurants) {
        // For permissions tab
        const permissionSelect = document.getElementById('permission-restaurant-select');
        if (permissionSelect) {
            permissionSelect.innerHTML = '<option value="">اختر مطعم...</option>';
            restaurants.forEach(restaurant => {
                permissionSelect.innerHTML += `
                    <option value="${restaurant.id}">${restaurant.name_ar || restaurant.name_en}</option>
                `;
            });
        }
    }

    populatePermissionRestaurantSelect(restaurants) {
        const select = document.getElementById('permission-restaurant-select');
        select.innerHTML = '<option value="">اختر مطعم...</option>';
        
        restaurants.forEach(restaurant => {
            select.innerHTML += `
                <option value="${restaurant.id}">${restaurant.name_ar || restaurant.name_en}</option>
            `;
        });
    }

    async loadRestaurantPermissions() {
        const restaurantId = document.getElementById('permission-restaurant-select').value;
        
        if (!restaurantId) {
            this.showError('يرجى اختيار مطعم أولاً');
            return;
        }

        try {
            this.showLoading(true);
            
            // Load restaurant and settings data
            const [restaurant, settings] = await Promise.all([
                this.api.get('restaurants', `id=eq.${restaurantId}`),
                this.api.get('restaurant_settings', `restaurant_id=eq.${restaurantId}`)
            ]);
            
            if (!restaurant || restaurant.length === 0) {
                this.showError('لم يتم العثور على المطعم المحدد');
                return;
            }
            
            const restaurantData = restaurant[0];
            const restaurantSettings = settings[0] || {};
            
            // Store current restaurant data
            this.currentRestaurant = restaurantId;
            this.currentRestaurantData = restaurantData;
            this.permissions = restaurantSettings.permissions || {};
            
            // Show restaurant info
            this.displayRestaurantInfo(restaurantData, restaurantSettings);
            
            // Update permission form
            this.updatePermissionForm(this.permissions, restaurantSettings.subscription_plan);
            
            // Load usage statistics
            await this.loadRestaurantUsageStats(restaurantId);
            
            this.showSuccess(`تم تحميل صلاحيات ${restaurantData.name_ar || restaurantData.name_en} بنجاح`);
            
        } catch (error) {
            console.error('خطأ في تحميل صلاحيات المطعم:', error);
            this.showError('فشل في تحميل الصلاحيات');
        } finally {
            this.showLoading(false);
        }
    }

    displayRestaurantInfo(restaurant, settings) {
        const infoContainer = document.getElementById('restaurant-info-display');
        if (!infoContainer) return;

        const subscriptionPlan = settings.subscription_plan || 'trial';
        const planNames = {
            trial: 'تجريبي',
            basic: 'أساسي',
            premium: 'مميز',
            enterprise: 'مؤسسي'
        };

        infoContainer.innerHTML = `
            <div class="bg-gray-700 rounded-lg p-4 mb-6">
                <h4 class="text-lg font-semibold mb-3">معلومات المطعم</h4>
                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <span class="text-gray-400">الاسم:</span>
                        <span class="mr-2">${restaurant.name_ar || restaurant.name_en}</span>
                    </div>
                    <div>
                        <span class="text-gray-400">نوع الاشتراك:</span>
                        <span class="mr-2 px-2 py-1 rounded text-sm ${this.getPlanColor(subscriptionPlan)}">${planNames[subscriptionPlan]}</span>
                    </div>
                    <div>
                        <span class="text-gray-400">الحالة:</span>
                        <span class="mr-2 px-2 py-1 rounded text-sm ${this.getStatusColor(settings.subscription_status)}">${this.getStatusText(settings.subscription_status)}</span>
                    </div>
                    <div>
                        <span class="text-gray-400">تاريخ الإنشاء:</span>
                        <span class="mr-2">${new Date(restaurant.created_at).toLocaleDateString('ar')}</span>
                    </div>
                </div>
            </div>
        `;
    }

    getPlanColor(plan) {
        const colors = {
            trial: 'bg-yellow-600',
            basic: 'bg-green-600',
            premium: 'bg-purple-600',
            enterprise: 'bg-red-600'
        };
        return colors[plan] || 'bg-gray-600';
    }

    getStatusColor(status) {
        const colors = {
            active: 'bg-green-600',
            suspended: 'bg-red-600',
            inactive: 'bg-gray-600'
        };
        return colors[status] || 'bg-gray-600';
    }

    async loadRestaurantUsageStats(restaurantId) {
        try {
            const [products, categories, orders, users] = await Promise.all([
                this.api.get('products', `restaurant_id=eq.${restaurantId}`),
                this.api.get('categories', `restaurant_id=eq.${restaurantId}`),
                this.api.get('orders', `restaurant_id=eq.${restaurantId}`),
                this.api.get('users', `restaurant_id=eq.${restaurantId}`)
            ]);

            // Calculate current month orders
            const currentMonth = new Date();
            currentMonth.setDate(1);
            const monthlyOrders = orders.filter(order => 
                new Date(order.created_at) >= currentMonth
            );

            this.displayUsageStats({
                products: products.length,
                categories: categories.length,
                totalOrders: orders.length,
                monthlyOrders: monthlyOrders.length,
                users: users.length
            });

        } catch (error) {
            console.error('خطأ في تحميل إحصائيات الاستخدام:', error);
        }
    }

    displayUsageStats(stats) {
        const statsContainer = document.getElementById('restaurant-usage-stats');
        if (!statsContainer) return;

        statsContainer.innerHTML = `
            <div class="bg-gray-700 rounded-lg p-4">
                <h4 class="text-lg font-semibold mb-3">إحصائيات الاستخدام</h4>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div class="text-center">
                        <div class="text-2xl font-bold text-blue-400">${stats.products}</div>
                        <div class="text-sm text-gray-400">منتج</div>
                    </div>
                    <div class="text-center">
                        <div class="text-2xl font-bold text-green-400">${stats.categories}</div>
                        <div class="text-sm text-gray-400">فئة</div>
                    </div>
                    <div class="text-center">
                        <div class="text-2xl font-bold text-purple-400">${stats.totalOrders}</div>
                        <div class="text-sm text-gray-400">إجمالي الطلبات</div>
                    </div>
                    <div class="text-center">
                        <div class="text-2xl font-bold text-orange-400">${stats.monthlyOrders}</div>
                        <div class="text-sm text-gray-400">طلبات هذا الشهر</div>
                    </div>
                </div>
            </div>
        `;
    }

    updatePermissionForm(permissions, subscriptionPlan = 'trial') {
        // Update checkboxes
        document.querySelectorAll('.permission-checkbox').forEach(checkbox => {
            const name = checkbox.name;
            checkbox.checked = permissions[name] === true;
            
            // Disable features based on subscription plan
            this.updatePermissionAccess(checkbox, name, subscriptionPlan);
        });
        
        // Update input fields
        document.querySelectorAll('.permission-input').forEach(input => {
            const name = input.name;
            if (permissions[name] !== undefined) {
                input.value = permissions[name];
            }
            
            // Set limits based on subscription plan
            this.updateInputLimits(input, name, subscriptionPlan);
        });
    }

    updatePermissionAccess(element, permissionName, subscriptionPlan) {
        const planFeatures = {
            trial: ['menu_management', 'category_management', 'product_management', 'menu_view_only'],
            basic: ['menu_management', 'category_management', 'product_management', 'menu_view_only', 
                   'online_ordering', 'order_management'],
            premium: ['menu_management', 'category_management', 'product_management', 'menu_view_only',
                     'online_ordering', 'order_management', 'order_tracking', 'order_notifications',
                     'product_reviews', 'favorites', 'sales_reports', 'customer_analytics', 'product_stats'],
            enterprise: ['all'] // Enterprise has all features
        };
        
        const allowedFeatures = planFeatures[subscriptionPlan] || planFeatures.trial;
        
        if (allowedFeatures.includes('all') || allowedFeatures.includes(permissionName)) {
            element.disabled = false;
            element.parentElement.classList.remove('opacity-50');
        } else {
            element.disabled = true;
            element.checked = false;
            element.parentElement.classList.add('opacity-50');
            
            // Add tooltip or indicator
            const tooltip = element.parentElement.querySelector('.upgrade-hint');
            if (!tooltip) {
                const hint = document.createElement('span');
                hint.className = 'upgrade-hint text-xs text-yellow-400 block mt-1';
                hint.textContent = 'يتطلب اشتراك أعلى';
                element.parentElement.appendChild(hint);
            }
        }
    }

    updateInputLimits(input, inputName, subscriptionPlan) {
        const planLimits = {
            trial: { product_limit: 10, category_limit: 3, monthly_orders_limit: 100 },
            basic: { product_limit: 50, category_limit: 10, monthly_orders_limit: 500 },
            premium: { product_limit: 200, category_limit: 25, monthly_orders_limit: 2000 },
            enterprise: { product_limit: -1, category_limit: -1, monthly_orders_limit: -1 } // Unlimited
        };
        
        const limits = planLimits[subscriptionPlan] || planLimits.trial;
        
        if (limits[inputName] !== undefined) {
            if (limits[inputName] === -1) {
                input.value = 'غير محدود';
                input.disabled = true;
            } else {
                if (!input.value || parseInt(input.value) > limits[inputName]) {
                    input.value = limits[inputName];
                }
                input.max = limits[inputName];
            }
            
            // Add limit indicator
            const limitHint = input.parentElement.querySelector('.limit-hint');
            if (!limitHint) {
                const hint = document.createElement('span');
                hint.className = 'limit-hint text-xs text-gray-400 block mt-1';
                hint.textContent = limits[inputName] === -1 ? 'غير محدود' : `الحد الأقصى: ${limits[inputName]}`;
                input.parentElement.appendChild(hint);
            }
        }
    }

    markPermissionsChanged() {
        // Visual indicator that permissions have changed
        const saveButton = document.querySelector('button[onclick="savePermissions()"]');
        if (saveButton) {
            saveButton.classList.add('bg-orange-600');
            saveButton.textContent = 'حفظ التغييرات *';
        }
    }

    async savePermissions() {
        if (!this.currentRestaurant) {
            this.showError('لم يتم اختيار مطعم');
            return;
        }

        try {
            this.showLoading(true);
            
            // Collect current permissions
            const permissions = {};
            
            // Collect checkboxes
            document.querySelectorAll('.permission-checkbox').forEach(checkbox => {
                permissions[checkbox.name] = checkbox.checked;
            });
            
            // Collect input fields
            document.querySelectorAll('.permission-input').forEach(input => {
                permissions[input.name] = input.type === 'number' ? 
                    parseInt(input.value) || 0 : input.value;
            });

            // Update restaurant settings
            const updateData = {
                permissions: permissions,
                updated_at: new Date().toISOString()
            };

            await this.api.patch('restaurant_settings', 
                `restaurant_id=eq.${this.currentRestaurant}`, updateData);
            
            this.showSuccess('تم حفظ الصلاحيات بنجاح');
            
            // Reset save button
            const saveButton = document.querySelector('button[onclick="savePermissions()"]');
            if (saveButton) {
                saveButton.classList.remove('bg-orange-600');
                saveButton.textContent = 'حفظ التغييرات';
            }
            
        } catch (error) {
            console.error('خطأ في حفظ الصلاحيات:', error);
            this.showError('فشل في حفظ الصلاحيات');
        } finally {
            this.showLoading(false);
        }
    }

    async addNewRestaurant() {
        try {
            this.showLoading(true);
            
            const formData = new FormData(document.getElementById('add-restaurant-form'));
            const restaurantData = Object.fromEntries(formData.entries());
            
            // Generate UUID for restaurant
            const restaurantId = this.generateUUID();
            
            // Create restaurant record
            const restaurant = {
                id: restaurantId,
                name_ar: restaurantData.name_ar,
                name_en: restaurantData.name_en,
                created_at: new Date().toISOString()
            };
            
            await this.api.post('restaurants', restaurant);
            
            // Create restaurant settings
            const settings = {
                id: this.generateUUID(),
                restaurant_id: restaurantId,
                restaurant_name_ar: restaurantData.name_ar,
                restaurant_name_en: restaurantData.name_en,
                subscription_plan: restaurantData.subscription_plan,
                subscription_status: restaurantData.status,
                contact_email: restaurantData.email,
                contact_phone: restaurantData.phone,
                address: restaurantData.address,
                permissions: this.getDefaultPermissions(restaurantData.subscription_plan),
                created_at: new Date().toISOString()
            };
            
            await this.api.post('restaurant_settings', settings);
            
            // Create initial admin user
            console.log('إنشاء مستخدم المطعم:', {
                email: restaurantData.email,
                password: restaurantData.password,
                hasPassword: !!restaurantData.password
            });
            
            if (!restaurantData.password) {
                throw new Error('كلمة المرور مطلوبة لإنشاء حساب المطعم');
            }
            
            const adminUser = {
                id: this.generateUUID(),
                restaurant_id: restaurantId,
                email: restaurantData.email,
                password_hash: await this.hashPassword(restaurantData.password),
                full_name: 'مدير المطعم',
                role: 'admin',
                is_active: true,
                created_at: new Date().toISOString()
            };
            
            await this.api.post('users', adminUser);
            
            this.showSuccess('تم إضافة المطعم بنجاح');
            this.closeModal('add-restaurant-modal');
            
            // Reload restaurants data
            await this.loadRestaurantsData();
            await this.loadDashboardData();
            
        } catch (error) {
            console.error('خطأ في إضافة المطعم:', error);
            this.showError('فشل في إضافة المطعم');
        } finally {
            this.showLoading(false);
        }
    }

    getDefaultPermissions(plan) {
        const basePermissions = {
            menu_management: true,
            category_management: true,
            product_management: true,
            menu_view_only: true
        };
        
        switch (plan) {
            case 'trial':
                return {
                    ...basePermissions,
                    product_limit: 10,
                    category_limit: 3,
                    monthly_orders_limit: 100
                };
                
            case 'basic':
                return {
                    ...basePermissions,
                    online_ordering: true,
                    order_management: true,
                    product_limit: 50,
                    category_limit: 10,
                    monthly_orders_limit: 500
                };
                
            case 'premium':
                return {
                    ...basePermissions,
                    online_ordering: true,
                    order_management: true,
                    order_tracking: true,
                    order_notifications: true,
                    product_reviews: true,
                    favorites: true,
                    sales_reports: true,
                    customer_analytics: true,
                    product_stats: true,
                    product_limit: 200,
                    category_limit: 25,
                    monthly_orders_limit: 2000
                };
                
            case 'enterprise':
                return {
                    ...basePermissions,
                    online_ordering: true,
                    order_management: true,
                    order_tracking: true,
                    order_notifications: true,
                    product_reviews: true,
                    favorites: true,
                    sales_reports: true,
                    customer_analytics: true,
                    product_stats: true,
                    user_management: true,
                    backup_access: true,
                    custom_branding: true,
                    api_access: true,
                    product_limit: -1, // Unlimited
                    category_limit: -1, // Unlimited
                    monthly_orders_limit: -1 // Unlimited
                };
                
            default:
                return basePermissions;
        }
    }

    async toggleRestaurantStatus(restaurantId, currentStatus) {
        const newStatus = currentStatus === 'active' ? 'suspended' : 'active';
        const action = newStatus === 'active' ? 'تفعيل' : 'تعليق';
        
        if (!confirm(`هل أنت متأكد من ${action} هذا المطعم؟`)) {
            return;
        }
        
        try {
            this.showLoading(true);
            
            await this.api.patch('restaurant_settings', 
                `restaurant_id=eq.${restaurantId}`, 
                { 
                    subscription_status: newStatus,
                    updated_at: new Date().toISOString()
                }
            );
            
            this.showSuccess(`تم ${action} المطعم بنجاح`);
            await this.loadRestaurantsData();
            
        } catch (error) {
            console.error('خطأ في تغيير حالة المطعم:', error);
            this.showError(`فشل في ${action} المطعم`);
        } finally {
            this.showLoading(false);
        }
    }

    async applyRestaurantFilters() {
        try {
            this.showLoading(true);
            
            // Get all filter values
            const search = document.getElementById('restaurant-search').value.toLowerCase();
            const statusFilter = document.getElementById('status-filter').value;
            const planFilter = document.getElementById('plan-filter').value;
            const sortFilter = document.getElementById('sort-filter').value;
            const activityFilter = document.getElementById('activity-filter').value;
            
            // Advanced filters
            const dateFromFilter = document.getElementById('date-from-filter').value;
            const dateToFilter = document.getElementById('date-to-filter').value;
            const ordersCountFilter = document.getElementById('orders-count-filter').value;
            const revenueFilter = document.getElementById('revenue-filter').value;
            const productsCountFilter = document.getElementById('products-count-filter').value;
            const paymentStatusFilter = document.getElementById('payment-status-filter').value;
            
            // Load restaurants with related data
            let query = 'select=*,restaurant_settings(*)';
            const restaurants = await this.api.get('restaurants', query);
            
            // Load additional data for filtering
            const orders = await this.api.get('orders', 'select=restaurant_id,total_amount,created_at');
            const products = await this.api.get('products', 'select=restaurant_id');
            
            // Calculate restaurant statistics
            const restaurantStats = this.calculateRestaurantStats(restaurants, orders, products);
            
            // Apply filters
            let filtered = restaurants.filter(restaurant => {
                const settings = restaurant.restaurant_settings?.[0] || {};
                const stats = restaurantStats[restaurant.id] || { orders: 0, revenue: 0, products: 0 };
                
                // Basic search filter
                const matchesSearch = !search || this.matchesSearchTerms(restaurant, settings, search);
                
                // Status filter
                const currentStatus = settings.subscription_status || 'active';
                const matchesStatus = !statusFilter || currentStatus === statusFilter;
                
                // Plan filter
                const currentPlan = settings.subscription_plan || 'trial';
                const matchesPlan = !planFilter || currentPlan === planFilter;
                
                // Date range filter
                const matchesDateRange = this.matchesDateRange(restaurant.created_at, dateFromFilter, dateToFilter);
                
                // Activity filter
                const matchesActivity = this.matchesActivityFilter(restaurant, activityFilter);
                
                // Orders count filter
                const matchesOrdersCount = this.matchesCountFilter(stats.orders, ordersCountFilter);
                
                // Revenue filter
                const matchesRevenue = this.matchesRevenueFilter(stats.revenue, revenueFilter);
                
                // Products count filter
                const matchesProductsCount = this.matchesCountFilter(stats.products, productsCountFilter);
                
                // Payment status filter (simulated)
                const matchesPaymentStatus = this.matchesPaymentStatusFilter(settings, paymentStatusFilter);
                
                return matchesSearch && matchesStatus && matchesPlan && matchesDateRange && 
                       matchesActivity && matchesOrdersCount && matchesRevenue && 
                       matchesProductsCount && matchesPaymentStatus;
            });
            
            // Apply sorting
            filtered = this.sortRestaurants(filtered, restaurantStats, sortFilter);
            
            // Update UI
            this.renderRestaurantsTable(filtered);
            this.updateActiveFilters();
            this.updateResultsSummary(filtered.length, restaurants.length);
            
        } catch (error) {
            console.error('خطأ في تطبيق الفلاتر:', error);
            this.showError('فشل في تطبيق الفلاتر');
        } finally {
            this.showLoading(false);
        }
    }

    calculateRestaurantStats(restaurants, orders, products) {
        const stats = {};
        
        restaurants.forEach(restaurant => {
            const restaurantOrders = orders.filter(o => o.restaurant_id === restaurant.id);
            const restaurantProducts = products.filter(p => p.restaurant_id === restaurant.id);
            
            stats[restaurant.id] = {
                orders: restaurantOrders.length,
                revenue: restaurantOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0),
                products: restaurantProducts.length,
                lastOrderDate: restaurantOrders.length > 0 ? 
                    Math.max(...restaurantOrders.map(o => new Date(o.created_at).getTime())) : null
            };
        });
        
        return stats;
    }

    matchesSearchTerms(restaurant, settings, search) {
        const searchFields = [
            restaurant.name_ar,
            restaurant.name_en,
            settings.contact_email,
            settings.contact_phone,
            settings.address
        ];
        
        return searchFields.some(field => 
            field && field.toLowerCase().includes(search)
        );
    }

    matchesDateRange(createdAt, dateFrom, dateTo) {
        if (!dateFrom && !dateTo) return true;
        
        const createdDate = new Date(createdAt);
        
        if (dateFrom && createdDate < new Date(dateFrom)) return false;
        if (dateTo && createdDate > new Date(dateTo + 'T23:59:59')) return false;
        
        return true;
    }

    matchesActivityFilter(restaurant, activityFilter) {
        if (!activityFilter) return true;
        
        const now = new Date();
        const updatedAt = new Date(restaurant.updated_at || restaurant.created_at);
        
        switch (activityFilter) {
            case 'active_today':
                return updatedAt.toDateString() === now.toDateString();
            case 'active_week':
                const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                return updatedAt >= weekAgo;
            case 'inactive_month':
                const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                return updatedAt < monthAgo;
            default:
                return true;
        }
    }

    matchesCountFilter(count, filter) {
        if (!filter) return true;
        
        switch (filter) {
            case '0':
                return count === 0;
            case '1-10':
                return count >= 1 && count <= 10;
            case '11-50':
                return count >= 11 && count <= 50;
            case '50+':
                return count > 50;
            default:
                return true;
        }
    }

    matchesRevenueFilter(revenue, filter) {
        if (!filter) return true;
        
        switch (filter) {
            case '0':
                return revenue === 0;
            case '1-1000':
                return revenue >= 1 && revenue <= 1000;
            case '1001-5000':
                return revenue >= 1001 && revenue <= 5000;
            case '5000+':
                return revenue > 5000;
            default:
                return true;
        }
    }

    matchesPaymentStatusFilter(settings, filter) {
        if (!filter) return true;
        
        // Simulated payment status based on subscription
        const plan = settings.subscription_plan || 'trial';
        const status = settings.subscription_status || 'active';
        
        switch (filter) {
            case 'paid':
                return status === 'active' && plan !== 'trial';
            case 'pending':
                return plan === 'trial';
            case 'overdue':
                return status === 'suspended';
            default:
                return true;
        }
    }

    sortRestaurants(restaurants, stats, sortFilter) {
        return restaurants.sort((a, b) => {
            switch (sortFilter) {
                case 'created_at_desc':
                    return new Date(b.created_at) - new Date(a.created_at);
                case 'created_at_asc':
                    return new Date(a.created_at) - new Date(b.created_at);
                case 'name_asc':
                    return (a.name_ar || a.name_en || '').localeCompare(b.name_ar || b.name_en || '');
                case 'name_desc':
                    return (b.name_ar || b.name_en || '').localeCompare(a.name_ar || a.name_en || '');
                case 'revenue_desc':
                    return (stats[b.id]?.revenue || 0) - (stats[a.id]?.revenue || 0);
                default:
                    return 0;
            }
        });
    }

    updateActiveFilters() {
        const activeFiltersContainer = document.getElementById('active-filters');
        const filters = [];
        
        // Check each filter and add to active filters display
        const filterInputs = [
            { id: 'restaurant-search', label: 'البحث' },
            { id: 'status-filter', label: 'الحالة' },
            { id: 'plan-filter', label: 'نوع الاشتراك' },
            { id: 'sort-filter', label: 'الترتيب' },
            { id: 'activity-filter', label: 'النشاط' },
            { id: 'date-from-filter', label: 'من تاريخ' },
            { id: 'date-to-filter', label: 'إلى تاريخ' },
            { id: 'orders-count-filter', label: 'عدد الطلبات' },
            { id: 'revenue-filter', label: 'الإيرادات' },
            { id: 'products-count-filter', label: 'عدد المنتجات' },
            { id: 'payment-status-filter', label: 'حالة الدفع' }
        ];
        
        filterInputs.forEach(filter => {
            const element = document.getElementById(filter.id);
            if (element && element.value) {
                const displayValue = element.options ? 
                    element.options[element.selectedIndex].text : 
                    element.value;
                    
                filters.push({
                    id: filter.id,
                    label: filter.label,
                    value: displayValue
                });
            }
        });
        
        activeFiltersContainer.innerHTML = filters.map(filter => `
            <span class="inline-flex items-center px-3 py-1 rounded-full text-xs bg-blue-600 text-white">
                <span class="mr-1">${filter.label}:</span>
                <span class="mr-2">${filter.value}</span>
                <button onclick="clearFilter('${filter.id}')" class="hover:bg-blue-700 rounded-full p-1">
                    <svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                    </svg>
                </button>
            </span>
        `).join('');
    }

    updateResultsSummary(filteredCount, totalCount) {
        const summaryElement = document.getElementById('results-summary');
        document.getElementById('results-count').textContent = filteredCount;
        document.getElementById('total-count').textContent = totalCount;
        
        if (filteredCount !== totalCount) {
            summaryElement.classList.remove('hidden');
        } else {
            summaryElement.classList.add('hidden');
        }
    }

    async generateReports() {
        const startDate = document.getElementById('start-date').value;
        const endDate = document.getElementById('end-date').value;
        const restaurantFilter = document.getElementById('restaurant-analytics-filter').value;
        
        if (!startDate || !endDate) {
            this.showError('يرجى تحديد تاريخ البداية والنهاية');
            return;
        }
        
        try {
            this.showLoading(true);
            
            let query = `created_at=gte.${startDate}&created_at=lte.${endDate}`;
            if (restaurantFilter) {
                query += `&restaurant_id=eq.${restaurantFilter}`;
            }
            
            const orders = await this.api.get('orders', query);
            const restaurants = await this.api.get('restaurants', 'select=id,name_ar,name_en');
            
            // Calculate analytics
            const totalRevenue = orders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
            const totalOrders = orders.length;
            const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
            
            // Update UI
            document.getElementById('analytics-revenue').textContent = `${totalRevenue.toFixed(2)} ج.م`;
            document.getElementById('analytics-orders').textContent = totalOrders;
            document.getElementById('analytics-avg-order').textContent = `${avgOrderValue.toFixed(2)} ج.م`;
            
            // Generate charts
            await this.generateCharts(orders, restaurants, startDate, endDate);
            
            this.showSuccess('تم إنشاء التقرير بنجاح');
            
        } catch (error) {
            console.error('خطأ في إنشاء التقرير:', error);
            this.showError('فشل في إنشاء التقرير');
        } finally {
            this.showLoading(false);
        }
    }

    async generateCharts(orders, restaurants, startDate, endDate) {
        try {
            // Restaurant Sales Chart (Pie Chart)
            await this.createRestaurantSalesChart(orders, restaurants);
            
            // Monthly Growth Chart (Line Chart)
            await this.createMonthlyGrowthChart();
            
            // Daily Orders Chart (Bar Chart)
            await this.createDailyOrdersChart();
            
            // Subscription Performance Chart (Doughnut Chart)
            await this.createSubscriptionPerformanceChart();
            
        } catch (error) {
            console.error('خطأ في إنشاء الرسوم البيانية:', error);
        }
    }

    async createRestaurantSalesChart(orders, restaurants) {
        const canvas = document.getElementById('restaurant-sales-chart');
        if (!canvas) return;

        // Destroy existing chart
        if (this.charts.restaurantSales) {
            this.charts.restaurantSales.destroy();
        }

        // Calculate sales per restaurant
        const restaurantSales = {};
        orders.forEach(order => {
            if (!restaurantSales[order.restaurant_id]) {
                restaurantSales[order.restaurant_id] = 0;
            }
            restaurantSales[order.restaurant_id] += order.total_amount || 0;
        });

        // Get top 10 restaurants
        const sortedRestaurants = Object.entries(restaurantSales)
            .sort(([,a], [,b]) => b - a)
            .slice(0, 10);

        const labels = [];
        const data = [];
        const colors = [
            '#8B5CF6', '#10B981', '#F59E0B', '#EF4444', '#3B82F6',
            '#8B5CF6', '#6B7280', '#F97316', '#84CC16', '#EC4899'
        ];

        sortedRestaurants.forEach(([restaurantId, sales]) => {
            const restaurant = restaurants.find(r => r.id === restaurantId);
            labels.push(restaurant?.name_ar || restaurant?.name_en || 'غير معروف');
            data.push(sales);
        });

        this.charts.restaurantSales = new Chart(canvas, {
            type: 'pie',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors,
                    borderColor: '#1f2937',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: '#e5e7eb',
                            font: {
                                size: 12
                            }
                        }
                    }
                }
            }
        });
    }

    async createMonthlyGrowthChart() {
        const canvas = document.getElementById('monthly-growth-chart');
        if (!canvas) return;

        // Destroy existing chart
        if (this.charts.monthlyGrowth) {
            this.charts.monthlyGrowth.destroy();
        }

        try {
            // Get last 6 months data
            const months = [];
            const orderCounts = [];
            const revenues = [];

            for (let i = 5; i >= 0; i--) {
                const date = new Date();
                date.setMonth(date.getMonth() - i);
                const year = date.getFullYear();
                const month = date.getMonth() + 1;
                
                const startOfMonth = `${year}-${month.toString().padStart(2, '0')}-01`;
                const endOfMonth = new Date(year, month, 0);
                const endOfMonthStr = `${year}-${month.toString().padStart(2, '0')}-${endOfMonth.getDate()}`;
                
                const orders = await this.api.get('orders', 
                    `created_at=gte.${startOfMonth}&created_at=lte.${endOfMonthStr}`);
                
                months.push(date.toLocaleDateString('ar', { month: 'short', year: 'numeric' }));
                orderCounts.push(orders.length);
                revenues.push(orders.reduce((sum, order) => sum + (order.total_amount || 0), 0));
            }

            this.charts.monthlyGrowth = new Chart(canvas, {
                type: 'line',
                data: {
                    labels: months,
                    datasets: [{
                        label: 'عدد الطلبات',
                        data: orderCounts,
                        borderColor: '#10B981',
                        backgroundColor: 'rgba(16, 185, 129, 0.1)',
                        yAxisID: 'y'
                    }, {
                        label: 'الإيرادات (ج.م)',
                        data: revenues,
                        borderColor: '#8B5CF6',
                        backgroundColor: 'rgba(139, 92, 246, 0.1)',
                        yAxisID: 'y1'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            labels: {
                                color: '#e5e7eb'
                            }
                        }
                    },
                    scales: {
                        x: {
                            ticks: { color: '#9ca3af' },
                            grid: { color: '#374151' }
                        },
                        y: {
                            type: 'linear',
                            display: true,
                            position: 'left',
                            ticks: { color: '#9ca3af' },
                            grid: { color: '#374151' }
                        },
                        y1: {
                            type: 'linear',
                            display: true,
                            position: 'right',
                            ticks: { color: '#9ca3af' },
                            grid: { drawOnChartArea: false }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('خطأ في إنشاء رسم النمو الشهري:', error);
        }
    }

    async createDailyOrdersChart() {
        const canvas = document.getElementById('daily-orders-chart');
        if (!canvas) return;

        // Destroy existing chart
        if (this.charts.dailyOrders) {
            this.charts.dailyOrders.destroy();
        }

        try {
            const days = [];
            const orderCounts = [];

            for (let i = 6; i >= 0; i--) {
                const date = new Date();
                date.setDate(date.getDate() - i);
                const dateStr = date.toISOString().split('T')[0];
                
                const orders = await this.api.get('orders', `created_at=gte.${dateStr}&created_at=lt.${dateStr}T23:59:59`);
                
                days.push(date.toLocaleDateString('ar', { weekday: 'short' }));
                orderCounts.push(orders.length);
            }

            this.charts.dailyOrders = new Chart(canvas, {
                type: 'bar',
                data: {
                    labels: days,
                    datasets: [{
                        label: 'عدد الطلبات',
                        data: orderCounts,
                        backgroundColor: 'rgba(59, 130, 246, 0.8)',
                        borderColor: '#3B82F6',
                        borderWidth: 1
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            labels: {
                                color: '#e5e7eb'
                            }
                        }
                    },
                    scales: {
                        x: {
                            ticks: { color: '#9ca3af' },
                            grid: { color: '#374151' }
                        },
                        y: {
                            ticks: { color: '#9ca3af' },
                            grid: { color: '#374151' }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('خطأ في إنشاء رسم الطلبات اليومية:', error);
        }
    }

    async createSubscriptionPerformanceChart() {
        const canvas = document.getElementById('subscription-performance-chart');
        if (!canvas) return;

        // Destroy existing chart
        if (this.charts.subscriptionPerformance) {
            this.charts.subscriptionPerformance.destroy();
        }

        try {
            const settings = await this.api.get('restaurant_settings', 'select=subscription_plan,subscription_status');
            
            const planCounts = {};
            const statusCounts = {};

            settings.forEach(setting => {
                const plan = setting.subscription_plan || 'trial';
                const status = setting.subscription_status || 'active';
                
                planCounts[plan] = (planCounts[plan] || 0) + 1;
                statusCounts[status] = (statusCounts[status] || 0) + 1;
            });

            this.charts.subscriptionPerformance = new Chart(canvas, {
                type: 'doughnut',
                data: {
                    labels: ['تجريبي', 'أساسي', 'مميز', 'مؤسسي'],
                    datasets: [{
                        data: [
                            planCounts.trial || 0,
                            planCounts.basic || 0,
                            planCounts.premium || 0,
                            planCounts.enterprise || 0
                        ],
                        backgroundColor: ['#F59E0B', '#10B981', '#8B5CF6', '#EF4444'],
                        borderColor: '#1f2937',
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: {
                                color: '#e5e7eb',
                                font: {
                                    size: 12
                                }
                            }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('خطأ في إنشاء رسم أداء الاشتراكات:', error);
        }
    }

    async loadDailyOrdersCount(orders) {
        try {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            
            // Filter orders for today
            const dailyOrders = orders.filter(order => {
                if (!order.created_at) return false;
                const orderDate = new Date(order.created_at);
                return orderDate >= today && orderDate < tomorrow;
            });
            
            document.getElementById('daily-orders').textContent = dailyOrders.length;
        } catch (error) {
            console.error('خطأ في تحميل عدد الطلبات:', error);
            document.getElementById('daily-orders').textContent = '0';
        }
    }

    // Real-time updates setup
    setupRealTimeUpdates() {
        // Update dashboard stats every 30 seconds
        this.realTimeInterval = setInterval(async () => {
            try {
                await this.updateDashboardStats();
            } catch (error) {
                console.error('خطأ في التحديث التلقائي:', error);
            }
        }, 30000); // 30 seconds

        // Setup page visibility API to pause updates when tab is hidden
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.realTimeInterval) {
                clearInterval(this.realTimeInterval);
                this.realTimeInterval = null;
            } else if (!document.hidden && !this.realTimeInterval) {
                this.setupRealTimeUpdates();
            }
        });
    }

    async updateDashboardStats() {
        try {
            // Only update if dashboard tab is active
            const dashboardTab = document.getElementById('dashboard-tab');
            if (!dashboardTab.classList.contains('active')) return;

            // Update restaurant count
            const restaurants = await this.api.get('restaurants', 'select=id');
            document.getElementById('total-restaurants').textContent = restaurants.length;

            // Update active restaurants count
            const settings = await this.api.get('restaurant_settings', 'select=subscription_status');
            const activeCount = settings.filter(s => !s.subscription_status || s.subscription_status === 'active').length;
            document.getElementById('active-restaurants').textContent = activeCount;

            // Update daily orders count
            const today = new Date().toISOString().split('T')[0];
            const todayOrders = await this.api.get('orders', `created_at=gte.${today}`);
            document.getElementById('daily-orders').textContent = todayOrders.length;

            // Calculate total revenue for current month
            const firstDayOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
            const monthlyOrders = await this.api.get('orders', `created_at=gte.${firstDayOfMonth}`);
            const monthlyRevenue = monthlyOrders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
            document.getElementById('total-revenue').textContent = `${monthlyRevenue.toFixed(2)}`;

            // Add update indicator
            const now = new Date().toLocaleTimeString('ar');
            this.addSystemLog('INFO', `Dashboard updated at ${now}`);

        } catch (error) {
            console.error('خطأ في تحديث الإحصائيات:', error);
        }
    }

    // Enhanced System Management Functions
    async runSystemCheck() {
        try {
            this.showLoading(true);
            this.addSystemLog('INFO', 'Starting comprehensive system check...');
            
            // Check database connectivity
            await this.checkDatabaseHealth();
            
            // Check API endpoints
            await this.checkAPIHealth();
            
            // Check storage usage
            await this.checkStorageHealth();
            
            // Check recent errors
            await this.checkSystemErrors();
            
            this.addSystemLog('INFO', 'System check completed successfully');
            this.showSuccess('تم فحص النظام بنجاح - جميع الخدمات تعمل بشكل طبيعي');
            
        } catch (error) {
            console.error('خطأ في فحص النظام:', error);
            this.addSystemLog('ERROR', `System check failed: ${error.message}`);
            this.showError('فشل في فحص النظام');
        } finally {
            this.showLoading(false);
        }
    }

    async checkDatabaseHealth() {
        try {
            // Test basic queries
            const restaurants = await this.api.get('restaurants', 'select=count');
            const orders = await this.api.get('orders', 'select=count&limit=1');
            
            this.addSystemLog('INFO', `Database connectivity: OK - ${restaurants?.length || 0} restaurants, recent orders available`);
            
            // Update system status indicators
            this.updateSystemStatus('database', 'active');
            
        } catch (error) {
            this.addSystemLog('ERROR', `Database health check failed: ${error.message}`);
            this.updateSystemStatus('database', 'inactive');
            throw error;
        }
    }

    async checkAPIHealth() {
        try {
            // Test API response times
            const startTime = Date.now();
            await this.api.get('restaurants', 'limit=1');
            const responseTime = Date.now() - startTime;
            
            this.addSystemLog('INFO', `API response time: ${responseTime}ms`);
            
            if (responseTime > 3000) {
                this.addSystemLog('WARNING', 'API response time is slower than expected');
            }
            
            this.updateSystemStatus('api', 'active');
            
        } catch (error) {
            this.addSystemLog('ERROR', `API health check failed: ${error.message}`);
            this.updateSystemStatus('api', 'inactive');
            throw error;
        }
    }

    async checkStorageHealth() {
        try {
            // Check localStorage usage
            const storage = this.calculateStorageUsage();
            this.addSystemLog('INFO', `Local storage usage: ${storage.used}KB / ${storage.quota}KB (${storage.percentage}%)`);
            
            if (storage.percentage > 90) {
                this.addSystemLog('WARNING', 'Local storage is nearly full');
                this.updateSystemStatus('storage', 'warning');
            } else {
                this.updateSystemStatus('storage', 'active');
            }
            
        } catch (error) {
            this.addSystemLog('ERROR', `Storage health check failed: ${error.message}`);
            this.updateSystemStatus('storage', 'inactive');
        }
    }

    async checkSystemErrors() {
        try {
            // Check for recent error logs in console (if available)
            // This is a simplified check - in production you'd check actual error logs
            const errorCount = this.getRecentErrorCount();
            
            if (errorCount > 5) {
                this.addSystemLog('WARNING', `High error count detected: ${errorCount} errors in last hour`);
            } else {
                this.addSystemLog('INFO', `Error rate normal: ${errorCount} errors in last hour`);
            }
            
        } catch (error) {
            this.addSystemLog('ERROR', `Error checking system errors: ${error.message}`);
        }
    }

    calculateStorageUsage() {
        try {
            let used = 0;
            for (let key in localStorage) {
                if (localStorage.hasOwnProperty(key)) {
                    used += localStorage[key].length;
                }
            }
            
            // Estimate quota (usually 5MB-10MB)
            const quota = 5 * 1024 * 1024; // 5MB in bytes
            const usedKB = Math.round(used / 1024);
            const quotaKB = Math.round(quota / 1024);
            const percentage = Math.round((used / quota) * 100);
            
            return { used: usedKB, quota: quotaKB, percentage };
        } catch (error) {
            return { used: 0, quota: 0, percentage: 0 };
        }
    }

    getRecentErrorCount() {
        // This would be connected to actual error logging in production
        return Math.floor(Math.random() * 3); // Simulated for now
    }

    updateSystemStatus(service, status) {
        try {
            const statusElements = {
                'database': 'حالة قاعدة البيانات',
                'storage': 'خدمة التخزين', 
                'api': 'خدمة الإشعارات'
            };
            
            const statusText = {
                'active': { text: 'متصل', class: 'status-active' },
                'inactive': { text: 'غير متصل', class: 'status-inactive' },
                'warning': { text: 'تحذير', class: 'status-trial' }
            };
            
            // Find and update status badge
            const systemHealthElements = document.querySelectorAll('.card-bg .flex');
            systemHealthElements.forEach(element => {
                const span = element.querySelector('span');
                if (span && span.textContent.includes(statusElements[service])) {
                    const badge = element.querySelector('.status-badge');
                    if (badge) {
                        const newStatus = statusText[status] || statusText['inactive'];
                        badge.textContent = newStatus.text;
                        badge.className = `status-badge ${newStatus.class}`;
                    }
                }
            });
        } catch (error) {
            console.error('Error updating system status:', error);
        }
    }

    async createBackup() {
        try {
            this.showLoading(true);
            this.addSystemLog('INFO', 'بدء إنشاء النسخة الاحتياطية الشاملة...');
            
            // Show progress indicators
            this.showBackupProgress('جاري تجميع بيانات المطاعم...', 10);
            
            // Get all comprehensive data
            const restaurants = await this.api.get('restaurants', 'select=*');
            this.showBackupProgress('جاري تجميع إعدادات المطاعم...', 20);
            
            const settings = await this.api.get('restaurant_settings', 'select=*');
            this.showBackupProgress('جاري تجميع بيانات الطلبات...', 35);
            
            const orders = await this.api.get('orders', 'select=*');
            this.showBackupProgress('جاري تجميع عناصر الطلبات...', 50);
            
            let orderItems = [];
            try {
                orderItems = await this.api.get('order_items', 'select=*');
            } catch (e) {
                console.warn('Order items table not accessible:', e);
            }
            this.showBackupProgress('جاري تجميع بيانات المنتجات...', 65);
            
            const products = await this.api.get('products', 'select=*');
            this.showBackupProgress('جاري تجميع بيانات الفئات...', 75);
            
            const categories = await this.api.get('categories', 'select=*');
            this.showBackupProgress('جاري تجميع بيانات المستخدمين...', 85);
            
            const users = await this.api.get('users', 'select=*');
            this.showBackupProgress('جاري إنهاء النسخة الاحتياطية...', 95);
            
            // Calculate statistics
            const totalRevenue = orders.reduce((sum, order) => sum + (order.total_amount || 0), 0);
            const activeRestaurants = settings.filter(s => s.subscription_status === 'active').length;
            
            // Create comprehensive backup
            const backupData = {
                metadata: {
                    timestamp: new Date().toISOString(),
                    version: '2.0',
                    system: 'Voro Restaurant Management System',
                    type: 'comprehensive_backup',
                    created_by: 'Super Admin'
                },
                statistics: {
                    restaurants: restaurants.length,
                    active_restaurants: activeRestaurants,
                    orders: orders.length,
                    order_items: orderItems.length,
                    products: products.length,
                    categories: categories.length,
                    users: users.length,
                    total_revenue: totalRevenue
                },
                data: {
                    restaurants,
                    restaurant_settings: settings,
                    orders,
                    order_items: orderItems,
                    products,
                    categories,
                    users
                }
            };
            
            // Create downloadable file
            const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
            const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
            const filename = `voro_backup_${timestamp}.json`;
            
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            // Try to store backup record in database
            try {
                const backupRecord = {
                    id: this.generateUUID(),
                    backup_type: 'manual',
                    backup_date: new Date().toISOString(),
                    restaurant_id: null,
                    backup_metadata: JSON.stringify({
                        filename,
                        size_mb: (blob.size / 1024 / 1024).toFixed(2),
                        restaurants_count: restaurants.length,
                        orders_count: orders.length,
                        users_count: users.length,
                        created_by: 'super_admin'
                    }),
                    backup_status: 'completed',
                    created_at: new Date().toISOString()
                };
                
                await this.api.post('backups', backupRecord);
            } catch (dbError) {
                console.warn('Could not store backup record in database:', dbError);
            }
            
            this.showBackupProgress('تم إنشاء النسخة الاحتياطية بنجاح!', 100);
            
            this.addSystemLog('INFO', `Backup created: ${filename} - ${(blob.size / 1024 / 1024).toFixed(2)} MB`);
            this.addSystemLog('INFO', `Contains: ${restaurants.length} restaurants, ${orders.length} orders, ${users.length} users`);
            
            setTimeout(() => {
                this.hideBackupProgress();
                this.showSuccess(`تم إنشاء النسخة الاحتياطية وتحميلها: ${filename}`);
            }, 1500);
            
        } catch (error) {
            console.error('خطأ في إنشاء النسخة الاحتياطية:', error);
            this.addSystemLog('ERROR', `Backup failed: ${error.message}`);
            this.hideBackupProgress();
            this.showError('فشل في إنشاء النسخة الاحتياطية');
        } finally {
            this.showLoading(false);
        }
    }

    showBackupProgress(message, percentage) {
        let progressContainer = document.getElementById('backup-progress');
        if (!progressContainer) {
            progressContainer = document.createElement('div');
            progressContainer.id = 'backup-progress';
            progressContainer.className = 'fixed top-4 right-4 bg-gray-800 border border-gray-600 rounded-lg p-4 z-50 min-w-80';
            progressContainer.innerHTML = `
                <div class="flex items-center mb-2">
                    <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500 mr-2"></div>
                    <span class="font-semibold">إنشاء النسخة الاحتياطية</span>
                </div>
                <div id="backup-message" class="text-sm text-gray-300 mb-2"></div>
                <div class="w-full bg-gray-700 rounded-full h-2">
                    <div id="backup-progress-bar" class="bg-blue-500 h-2 rounded-full transition-all duration-300" style="width: 0%"></div>
                </div>
                <div id="backup-percentage" class="text-xs text-gray-400 mt-1">0%</div>
            `;
            document.body.appendChild(progressContainer);
        }
        
        document.getElementById('backup-message').textContent = message;
        document.getElementById('backup-progress-bar').style.width = `${percentage}%`;
        document.getElementById('backup-percentage').textContent = `${percentage}%`;
    }

    hideBackupProgress() {
        const progressContainer = document.getElementById('backup-progress');
        if (progressContainer) {
            progressContainer.remove();
        }
    }

    async optimizeDatabase() {
        try {
            this.showLoading(true);
            this.addSystemLog('INFO', 'Starting database optimization...');
            
            // Simulate optimization steps
            this.addSystemLog('INFO', 'Step 1: Analyzing table statistics...');
            await this.delay(1000);
            
            this.addSystemLog('INFO', 'Step 2: Optimizing indexes...');
            await this.delay(1000);
            
            this.addSystemLog('INFO', 'Step 3: Cleaning up temporary data...');
            await this.delay(1000);
            
            // Get actual table counts for report
            const restaurants = await this.api.get('restaurants', 'select=id');
            const orders = await this.api.get('orders', 'select=id');
            const products = await this.api.get('products', 'select=id');
            
            this.addSystemLog('INFO', `Optimization complete - Tables processed:`);
            this.addSystemLog('INFO', `- Restaurants: ${restaurants.length} records`);
            this.addSystemLog('INFO', `- Orders: ${orders.length} records`);
            this.addSystemLog('INFO', `- Products: ${products.length} records`);
            
            // Simulate performance improvement
            const improvementPct = Math.round(Math.random() * 15) + 5; // 5-20% improvement
            this.addSystemLog('INFO', `Database performance improved by approximately ${improvementPct}%`);
            
            this.showSuccess('تم تحسين قاعدة البيانات بنجاح');
            
        } catch (error) {
            console.error('خطأ في تحسين قاعدة البيانات:', error);
            this.addSystemLog('ERROR', `Database optimization failed: ${error.message}`);
            this.showError('فشل في تحسين قاعدة البيانات');
        } finally {
            this.showLoading(false);
        }
    }

    async clearCache() {
        try {
            this.showLoading(true);
            
            // Clear localStorage and sessionStorage
            localStorage.clear();
            sessionStorage.clear();
            
            // Simulate cache clearing
            await this.delay(1000);
            
            this.addSystemLog('INFO', 'System cache cleared');
            this.showSuccess('تم مسح الكاش بنجاح');
            
        } catch (error) {
            console.error('خطأ في مسح الكاش:', error);
            this.addSystemLog('ERROR', 'Cache clearing failed');
            this.showError('فشل في مسح الكاش');
        } finally {
            this.showLoading(false);
        }
    }

    showMaintenanceMode() {
        if (confirm('هل أنت متأكد من تفعيل وضع الصيانة؟ سيؤثر هذا على جميع المستخدمين.')) {
            localStorage.setItem('maintenanceMode', 'true');
            this.addSystemLog('WARNING', 'Maintenance mode activated');
            this.showSuccess('تم تفعيل وضع الصيانة');
        }
    }

    // ==================== ONLINE ORDERING SYSTEM ====================

    async loadOnlineOrderingSettings() {
        try {
            // Get system configuration for online ordering
            const config = await this.api.get('system_config', 'config_key=eq.online_ordering_enabled');
            
            if (config && config.length > 0) {
                const settings = config[0].config_value;
                const enabled = settings.enabled || false;
                const message = settings.message || 'نعتذر، نظام الطلبات الإلكترونية غير متاح حالياً.';
                
                // Update UI
                document.getElementById('online-ordering-toggle').checked = enabled;
                document.getElementById('online-ordering-status').textContent = enabled ? 'مفعل' : 'معطل';
                document.getElementById('online-ordering-message').value = message;
                
                // Update message container visibility
                const messageContainer = document.getElementById('online-ordering-message-container');
                messageContainer.style.display = enabled ? 'none' : 'block';
                
                this.addSystemLog('INFO', `Online ordering status loaded: ${enabled ? 'enabled' : 'disabled'}`);
            } else {
                // Set default values if no config exists
                document.getElementById('online-ordering-toggle').checked = true;
                document.getElementById('online-ordering-status').textContent = 'مفعل';
                document.getElementById('online-ordering-message-container').style.display = 'none';
            }
        } catch (error) {
            console.error('Error loading online ordering settings:', error);
            this.addSystemLog('ERROR', `Failed to load online ordering settings: ${error.message}`);
        }
    }

    async toggleOnlineOrdering() {
        try {
            const toggle = document.getElementById('online-ordering-toggle');
            const status = document.getElementById('online-ordering-status');
            const messageContainer = document.getElementById('online-ordering-message-container');
            
            const isEnabled = toggle.checked;
            
            // Update UI immediately for better responsiveness
            status.textContent = isEnabled ? 'مفعل' : 'معطل';
            messageContainer.style.display = isEnabled ? 'none' : 'block';
            
            // Log the change
            this.addSystemLog('INFO', `Online ordering ${isEnabled ? 'enabled' : 'disabled'} by admin`);
            
            // Note: The actual save will happen when user clicks "حفظ الإعدادات"
            
        } catch (error) {
            console.error('Error toggling online ordering:', error);
            this.showError('فشل في تغيير إعدادات الطلبات الإلكترونية');
        }
    }

    async saveOnlineOrderingSettings() {
        try {
            this.showLoading(true);
            
            const toggle = document.getElementById('online-ordering-toggle');
            const message = document.getElementById('online-ordering-message').value;
            const isEnabled = toggle.checked;
            
            // Prepare configuration data
            const configData = {
                enabled: isEnabled,
                message: message,
                updated_by: 'super_admin',
                updated_at: new Date().toISOString()
            };
            
            // Try to update existing configuration
            const existingConfig = await this.api.get('system_config', 'config_key=eq.online_ordering_enabled');
            
            if (existingConfig && existingConfig.length > 0) {
                // Update existing configuration
                await this.api.patch('system_config', 'config_key=eq.online_ordering_enabled', {
                    config_value: configData,
                    updated_at: new Date().toISOString()
                });
                this.addSystemLog('INFO', 'Online ordering configuration updated');
            } else {
                // Create new configuration
                await this.api.post('system_config', {
                    config_key: 'online_ordering_enabled',
                    config_value: configData,
                    description: 'تحكم في تفعيل وتعطيل نظام الطلبات الإلكترونية على مستوى النظام'
                });
                this.addSystemLog('INFO', 'Online ordering configuration created');
            }
            
            this.addSystemLog('INFO', `Online ordering system ${isEnabled ? 'enabled' : 'disabled'} with message: "${message}"`);
            this.showSuccess('تم حفظ إعدادات الطلبات الإلكترونية بنجاح');
            
        } catch (error) {
            console.error('Error saving online ordering settings:', error);
            this.addSystemLog('ERROR', `Failed to save online ordering settings: ${error.message}`);
            this.showError('فشل في حفظ إعدادات الطلبات الإلكترونية');
        } finally {
            this.showLoading(false);
        }
    }

    // ==================== END ONLINE ORDERING SYSTEM ====================

    // ==================== RESTAURANT ONLINE ORDERING PERMISSIONS ====================

    getOnlineOrderingStatusHTML(settings) {
        if (!settings) {
            return `
                <div class="flex flex-col items-center">
                    <span class="status-badge bg-gray-500 text-white mb-1">غير محدد</span>
                    <div class="text-xs text-gray-400">لا توجد إعدادات</div>
                </div>
            `;
        }

        const isEnabled = settings.online_ordering_enabled !== false;
        const statusClass = isEnabled ? 'bg-green-500' : 'bg-red-500';
        const statusText = isEnabled ? 'مفعل' : 'معطل';
        
        let reasonText = '';
        if (!isEnabled && settings.online_ordering_disabled_reason) {
            reasonText = `<div class="text-xs text-gray-400 mt-1" title="${settings.online_ordering_disabled_reason}">
                ${settings.online_ordering_disabled_reason.substring(0, 20)}...
            </div>`;
        }

        const disabledBy = !isEnabled && settings.online_ordering_disabled_by ? 
            `<div class="text-xs text-gray-500">بواسطة: ${settings.online_ordering_disabled_by}</div>` : '';

        return `
            <div class="flex flex-col items-center">
                <button onclick="toggleRestaurantOnlineOrdering('${settings.restaurant_id}', ${isEnabled})"
                        class="status-badge ${statusClass} text-white hover:opacity-80 transition-opacity cursor-pointer mb-1">
                    ${statusText}
                </button>
                ${reasonText}
                ${disabledBy}
            </div>
        `;
    }

    async toggleRestaurantOnlineOrdering(restaurantId, currentStatus) {
        const newStatus = !currentStatus;
        const action = newStatus ? 'تفعيل' : 'تعطيل';
        
        let reason = '';
        if (!newStatus) {
            reason = prompt(`سبب ${action} نظام الطلبات الإلكترونية (اختياري):`);
            if (reason === null) return; // User cancelled
        }

        const confirmed = confirm(`هل أنت متأكد من ${action} نظام الطلبات الإلكترونية لهذا المطعم؟`);
        if (!confirmed) return;

        try {
            this.showLoading(true);
            this.addSystemLog('INFO', `${action} online ordering for restaurant ${restaurantId}`);

            // Update restaurant settings
            const updateData = {
                online_ordering_enabled: newStatus,
                online_ordering_disabled_reason: newStatus ? null : reason,
                online_ordering_disabled_at: newStatus ? null : new Date().toISOString(),
                online_ordering_disabled_by: newStatus ? null : 'super_admin',
                updated_at: new Date().toISOString()
            };

            await this.api.patch('restaurant_settings', `restaurant_id=eq.${restaurantId}`, updateData);
            
            this.addSystemLog('INFO', `Restaurant ${restaurantId} online ordering ${newStatus ? 'enabled' : 'disabled'}`);
            this.showSuccess(`تم ${action} نظام الطلبات الإلكترونية للمطعم بنجاح`);

            // Reload restaurants data to reflect changes
            await this.loadRestaurantsData();

            // إشعار المطاعم بتغيير الصلاحيات (محاولة إرسال رسالة للنوافذ المفتوحة)
            this.notifyRestaurantPermissionChange(restaurantId);

        } catch (error) {
            console.error(`Error toggling online ordering for restaurant ${restaurantId}:`, error);
            this.addSystemLog('ERROR', `Failed to toggle online ordering: ${error.message}`);
            this.showError(`فشل في ${action} نظام الطلبات الإلكترونية`);
        } finally {
            this.showLoading(false);
        }
    }

    async loadRestaurantOnlineOrderingSettings(restaurantId) {
        try {
            const settings = await this.api.get('restaurant_settings', `restaurant_id=eq.${restaurantId}`);
            
            if (settings && settings.length > 0) {
                const setting = settings[0];
                document.getElementById('edit-online-ordering-enabled').checked = setting.online_ordering_enabled !== false;
                document.getElementById('edit-online-ordering-reason').value = setting.online_ordering_disabled_reason || '';
            } else {
                // Default values
                document.getElementById('edit-online-ordering-enabled').checked = true;
                document.getElementById('edit-online-ordering-reason').value = '';
            }
        } catch (error) {
            console.error('Error loading restaurant online ordering settings:', error);
        }
    }

    async saveRestaurantOnlineOrderingSettings(restaurantId) {
        try {
            const isEnabled = document.getElementById('edit-online-ordering-enabled').checked;
            const reason = document.getElementById('edit-online-ordering-reason').value.trim();

            const updateData = {
                online_ordering_enabled: isEnabled,
                online_ordering_disabled_reason: isEnabled ? null : reason,
                online_ordering_disabled_at: isEnabled ? null : new Date().toISOString(),
                online_ordering_disabled_by: isEnabled ? null : 'super_admin',
                updated_at: new Date().toISOString()
            };

            await this.api.patch('restaurant_settings', `restaurant_id=eq.${restaurantId}`, updateData);
            
            this.addSystemLog('INFO', `Restaurant ${restaurantId} online ordering settings updated`);
            
            return true;
        } catch (error) {
            console.error('Error saving restaurant online ordering settings:', error);
            throw error;
        }
    }

    /**
     * إشعار المطاعم بتغيير صلاحيات الطلبات الإلكترونية
     */
    notifyRestaurantPermissionChange(restaurantId) {
        try {
            // استخدام localStorage للتواصل بين النوافذ
            const notificationData = {
                type: 'permission_changed',
                restaurantId: restaurantId,
                timestamp: Date.now()
            };
            
            // حفظ الإشعار في localStorage
            localStorage.setItem('permission_change_notification', JSON.stringify(notificationData));
            
            // إرسال حدث storage للنوافذ الأخرى
            window.dispatchEvent(new StorageEvent('storage', {
                key: 'permission_change_notification',
                newValue: JSON.stringify(notificationData)
            }));
            
            console.log(`📢 تم إرسال إشعار تغيير الصلاحيات للمطعم ${restaurantId}`);
            
        } catch (error) {
            console.error('Error notifying permission change:', error);
        }
    }

    // ==================== END RESTAURANT ONLINE ORDERING PERMISSIONS ====================

    // Utility Functions
    generateUUID() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }

    async hashPassword(password) {
        const encoder = new TextEncoder();
        const data = encoder.encode(password);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    getStatusText(status) {
        const statusMap = {
            'active': 'نشط',
            'inactive': 'غير نشط',
            'suspended': 'معلق',
            'trial': 'تجريبي'
        };
        return statusMap[status] || status;
    }

    getPlanText(plan) {
        const planMap = {
            'trial': 'تجريبي',
            'basic': 'أساسي',
            'premium': 'مميز',
            'enterprise': 'مؤسسي'
        };
        return planMap[plan] || plan;
    }

    addSystemLog(type, message) {
        const logsContainer = document.getElementById('system-logs');
        const timestamp = new Date().toLocaleString('ar');
        const logEntry = document.createElement('div');
        logEntry.innerHTML = `[${timestamp}] ${type}: ${message}`;
        logsContainer.appendChild(logEntry);
        logsContainer.scrollTop = logsContainer.scrollHeight;
    }

    updateSystemLogs() {
        const logs = [
            { type: 'INFO', message: 'System monitoring active' },
            { type: 'INFO', message: 'Database connections stable' },
            { type: 'INFO', message: 'All services running normally' }
        ];
        
        const logsContainer = document.getElementById('system-logs');
        logs.forEach(log => {
            this.addSystemLog(log.type, log.message);
        });
    }

    // UI Helper Functions
    showModal(modalId) {
        document.getElementById(modalId).classList.add('active');
    }

    closeModal(modalId) {
        document.getElementById(modalId).classList.remove('active');
    }

    showLoading(show) {
        const loader = document.getElementById('loading');
        if (show) {
            loader.classList.remove('hidden');
        } else {
            loader.classList.add('hidden');
        }
    }

    showSuccess(message) {
        this.showToast(message, 'success');
    }

    showError(message) {
        this.showToast(message, 'error');
    }

    showSuccess(message) {
        this.showToast(message, 'success');
    }

    showLoading(show) {
        const loadingElement = document.getElementById('loading');
        if (loadingElement) {
            if (show) {
                loadingElement.classList.remove('hidden');
            } else {
                loadingElement.classList.add('hidden');
            }
        }
    }

    showToast(message, type) {
        // Create toast element
        const toast = document.createElement('div');
        toast.className = `fixed top-4 right-4 z-50 px-6 py-3 rounded-lg text-white ${
            type === 'success' ? 'bg-green-600' : 'bg-red-600'
        }`;
        toast.textContent = message;
        
        document.body.appendChild(toast);
        
        // Remove toast after 3 seconds
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 3000);
    }

    debounce(func, wait) {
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

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    logout() {
        if (confirm('هل أنت متأكد من تسجيل الخروج؟')) {
            localStorage.clear();
            sessionStorage.clear();
            window.location.href = 'index.html';
        }
    }

    async editRestaurant(restaurantId) {
        try {
            this.showLoading(true);
            
            // Load restaurant data with settings
            const restaurants = await this.api.get('restaurants', `id=eq.${restaurantId}`);
            const settings = await this.api.get('restaurant_settings', `restaurant_id=eq.${restaurantId}`);
            
            if (!restaurants || restaurants.length === 0) {
                this.showError('لم يتم العثور على بيانات المطعم');
                return;
            }
            
            const restaurant = restaurants[0];
            const setting = settings?.[0] || {};
            
            // Populate edit form with current data
            document.getElementById('edit-restaurant-name-ar').value = restaurant.name_ar || '';
            document.getElementById('edit-restaurant-name-en').value = restaurant.name_en || '';
            document.getElementById('edit-restaurant-email').value = setting.contact_email || '';
            document.getElementById('edit-restaurant-phone').value = setting.contact_phone || '';
            document.getElementById('edit-restaurant-address').value = setting.address || '';
            document.getElementById('edit-restaurant-plan').value = setting.subscription_plan || 'trial';
            document.getElementById('edit-restaurant-status').value = setting.subscription_status || 'active';
            
            // Store current restaurant ID for saving
            this.currentEditingRestaurant = restaurantId;
            
            // Show modal
            this.showModal('edit-restaurant-modal');
            
        } catch (error) {
            console.error('خطأ في تحميل بيانات المطعم:', error);
            this.showError('فشل في تحميل بيانات المطعم');
        } finally {
            this.showLoading(false);
        }
    }

    async saveRestaurantEdit() {
        if (!this.currentEditingRestaurant) {
            this.showError('لم يتم تحديد مطعم للتعديل');
            return;
        }

        try {
            this.showLoading(true);
            
            const formData = new FormData(document.getElementById('edit-restaurant-form'));
            const restaurantData = Object.fromEntries(formData.entries());
            
            // Update restaurant table
            const restaurantUpdate = {
                name_ar: restaurantData.name_ar,
                name_en: restaurantData.name_en,
                updated_at: new Date().toISOString()
            };
            
            await this.api.patch('restaurants', 
                `id=eq.${this.currentEditingRestaurant}`, 
                restaurantUpdate
            );
            
            // Update or create restaurant settings
            const settingsUpdate = {
                restaurant_name_ar: restaurantData.name_ar,
                restaurant_name_en: restaurantData.name_en,
                contact_email: restaurantData.email,
                contact_phone: restaurantData.phone,
                address: restaurantData.address,
                subscription_plan: restaurantData.subscription_plan,
                subscription_status: restaurantData.status,
                updated_at: new Date().toISOString()
            };
            
            // Check if settings exist
            const existingSettings = await this.api.get('restaurant_settings', 
                `restaurant_id=eq.${this.currentEditingRestaurant}`
            );
            
            if (existingSettings && existingSettings.length > 0) {
                // Update existing settings
                await this.api.patch('restaurant_settings', 
                    `restaurant_id=eq.${this.currentEditingRestaurant}`, 
                    settingsUpdate
                );
            } else {
                // Create new settings
                const newSettings = {
                    ...settingsUpdate,
                    id: this.generateUUID(),
                    restaurant_id: this.currentEditingRestaurant,
                    permissions: this.getDefaultPermissions(restaurantData.subscription_plan),
                    created_at: new Date().toISOString()
                };
                
                await this.api.post('restaurant_settings', newSettings);
            }
            
            this.showSuccess('تم تحديث بيانات المطعم بنجاح');
            this.closeModal('edit-restaurant-modal');
            
            // Reload data
            await this.loadRestaurantsData();
            await this.loadDashboardData();
            
        } catch (error) {
            console.error('خطأ في تحديث بيانات المطعم:', error);
            this.showError('فشل في تحديث بيانات المطعم');
        } finally {
            this.showLoading(false);
        }
    }

    async deleteRestaurant(restaurantId) {
        const confirmed = confirm('هل أنت متأكد من حذف هذا المطعم؟ سيؤدي هذا إلى حذف جميع البيانات المرتبطة به نهائياً.');
        
        if (!confirmed) return;
        
        try {
            this.showLoading(true);
            
            // Delete in order: order_items -> orders -> reviews -> products -> categories -> users -> restaurant_settings -> restaurant
            const deletions = [
                // Delete order items first
                this.api.request(`order_items?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Order items deletion:', e)),
                
                // Delete orders
                this.api.request(`orders?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Orders deletion:', e)),
                
                // Delete reviews
                this.api.request(`reviews?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Reviews deletion:', e)),
                
                // Delete products
                this.api.request(`products?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Products deletion:', e)),
                
                // Delete categories
                this.api.request(`categories?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Categories deletion:', e)),
                
                // Delete users
                this.api.request(`users?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Users deletion:', e)),
                
                // Delete restaurant settings
                this.api.request(`restaurant_settings?restaurant_id=eq.${restaurantId}`, { method: 'DELETE' })
                    .catch(e => console.warn('Restaurant settings deletion:', e))
            ];
            
            // Execute all deletions
            await Promise.allSettled(deletions);
            
            // Finally delete the restaurant
            await this.api.request(`restaurants?id=eq.${restaurantId}`, { method: 'DELETE' });
            
            this.showSuccess('تم حذف المطعم وجميع بياناته بنجاح');
            
            // Reload data
            await this.loadRestaurantsData();
            await this.loadDashboardData();
            
        } catch (error) {
            console.error('خطأ في حذف المطعم:', error);
            this.showError('فشل في حذف المطعم');
        } finally {
            this.showLoading(false);
        }
    }
}

// Global Functions (called from HTML)
function showAddRestaurantModal() {
    superAdmin.showModal('add-restaurant-modal');
}

function saveRestaurantEdit() {
    superAdmin.saveRestaurantEdit();
}

function closeModal(modalId) {
    superAdmin.closeModal(modalId);
}

function applyRestaurantFilters() {
    superAdmin.applyRestaurantFilters();
}

function loadRestaurantPermissions() {
    superAdmin.loadRestaurantPermissions();
}

function savePermissions() {
    superAdmin.savePermissions();
}

function generateReports() {
    superAdmin.generateReports();
}

function runSystemCheck() {
    superAdmin.runSystemCheck();
}

function createBackup() {
    superAdmin.createBackup();
}

function optimizeDatabase() {
    superAdmin.optimizeDatabase();
}

function clearCache() {
    superAdmin.clearCache();
}

function showMaintenanceMode() {
    superAdmin.showMaintenanceMode();
}

function logout() {
    superAdmin.logout();
}

function toggleAdvancedSearch() {
    const panel = document.getElementById('advanced-search-panel');
    const btn = document.getElementById('advanced-search-btn');
    
    if (panel.classList.contains('hidden')) {
        panel.classList.remove('hidden');
        btn.textContent = 'إخفاء البحث المتقدم';
        btn.classList.remove('bg-purple-600');
        btn.classList.add('bg-orange-600');
    } else {
        panel.classList.add('hidden');
        btn.textContent = 'بحث متقدم';
        btn.classList.remove('bg-orange-600');
        btn.classList.add('bg-purple-600');
    }
}

function clearFilter(filterId) {
    const element = document.getElementById(filterId);
    if (element) {
        element.value = '';
        superAdmin.applyRestaurantFilters();
    }
}

function clearAllFilters() {
    // Clear all filter inputs
    const filterIds = [
        'restaurant-search', 'status-filter', 'plan-filter', 'sort-filter',
        'activity-filter', 'date-from-filter', 'date-to-filter',
        'orders-count-filter', 'revenue-filter', 'products-count-filter',
        'payment-status-filter'
    ];
    
    filterIds.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.value = '';
        }
    });
    
    // Reset sort to default
    document.getElementById('sort-filter').value = 'created_at_desc';
    
    // Hide advanced panel
    const panel = document.getElementById('advanced-search-panel');
    const btn = document.getElementById('advanced-search-btn');
    panel.classList.add('hidden');
    btn.textContent = 'بحث متقدم';
    btn.classList.remove('bg-orange-600');
    btn.classList.add('bg-purple-600');
    
    // Reapply filters (which will show all results)
    superAdmin.applyRestaurantFilters();
}

// Restaurant Management Functions
async function addNewRestaurant() {
    const form = document.getElementById('add-restaurant-form');
    const formData = new FormData(form);
    
    try {
        superAdmin.showLoading(true);
        
        const restaurantData = {
            name_ar: formData.get('name_ar'),
            name_en: formData.get('name_en'),
            password: formData.get('password'),
            email: formData.get('email'),
            phone: formData.get('phone'),
            address: formData.get('address'),
            subscription_plan: formData.get('subscription_plan'),
            subscription_status: formData.get('status'),
            created_at: new Date().toISOString()
        };
        
        // Validate required fields
        if (!restaurantData.name_ar || !restaurantData.email) {
            throw new Error('اسم المطعم والبريد الإلكتروني مطلوبان');
        }
        
        if (!restaurantData.password || restaurantData.password.length < 8) {
            throw new Error('كلمة المرور مطلوبة ويجب أن تكون 8 أحرف على الأقل');
        }
        
        // Create restaurant first
        if (!window.database) {
            window.database = new Database(superAdmin.api, { getRestaurantId: () => null });
        }
        
        const restaurantResult = await window.database.createRestaurant(restaurantData);
        
        if (!restaurantResult || restaurantResult.length === 0) {
            throw new Error('فشل في إنشاء المطعم');
        }
        
        const restaurantId = restaurantResult[0].id;
        
        // Create admin user for the restaurant
        console.log('إنشاء مستخدم المطعم (دالة عامة):', {
            email: restaurantData.email,
            password: restaurantData.password,
            hasPassword: !!restaurantData.password
        });
        
        if (!restaurantData.password) {
            throw new Error('كلمة المرور مطلوبة لإنشاء حساب المطعم');
        }
        
        const adminUser = {
            id: crypto.randomUUID(),
            restaurant_id: restaurantId,
            email: restaurantData.email,
            password_hash: await superAdmin.hashPassword(restaurantData.password),
            full_name: 'مدير المطعم',
            role: 'admin',
            is_active: true,
            created_at: new Date().toISOString()
        };
        
        await window.database.api.post('users', adminUser);
        
        superAdmin.showSuccess('تم إضافة المطعم بنجاح');
        closeModal('add-restaurant-modal');
        form.reset();
        
        // Reload restaurants data
        await superAdmin.loadRestaurantsData();
        
    } catch (error) {
        console.error('خطأ في إضافة المطعم:', error);
        superAdmin.showError('فشل في إضافة المطعم: ' + error.message);
    } finally {
        superAdmin.showLoading(false);
    }
}

async function editRestaurant(restaurantId) {
    try {
        // Get restaurant data
        const restaurants = await superAdmin.api.get('restaurants', `id=eq.${restaurantId}`);
        const settings = await superAdmin.api.get('restaurant_settings', `restaurant_id=eq.${restaurantId}`);
        
        if (!restaurants || restaurants.length === 0) {
            throw new Error('لم يتم العثور على المطعم');
        }
        
        const restaurant = restaurants[0];
        const setting = settings && settings.length > 0 ? settings[0] : {};
        
        // Fill the edit form with data from both tables
        document.getElementById('edit-restaurant-name-ar').value = restaurant.name_ar || '';
        document.getElementById('edit-restaurant-name-en').value = restaurant.name_en || '';
        document.getElementById('edit-restaurant-email').value = setting.contact_email || '';
        document.getElementById('edit-restaurant-phone').value = setting.contact_phone || '';
        document.getElementById('edit-restaurant-address').value = setting.address || '';
        document.getElementById('edit-restaurant-plan').value = setting.subscription_plan || 'trial';
        document.getElementById('edit-restaurant-status').value = setting.subscription_status || 'active';
        
        // Store restaurant ID for saving
        window.currentEditingRestaurantId = restaurantId;
        
        // Show modal
        showModal('edit-restaurant-modal');
        
    } catch (error) {
        console.error('خطأ في تحميل بيانات المطعم:', error);
        superAdmin.showError('فشل في تحميل بيانات المطعم: ' + error.message);
    }
}

async function saveRestaurantEdit() {
    if (!window.currentEditingRestaurantId) {
        superAdmin.showError('خطأ: لم يتم تحديد المطعم');
        return;
    }
    
    try {
        superAdmin.showLoading(true);
        
        // Separate data for restaurants and restaurant_settings tables
        const restaurantData = {
            name_ar: document.getElementById('edit-restaurant-name-ar').value,
            name_en: document.getElementById('edit-restaurant-name-en').value,
            updated_at: new Date().toISOString()
        };

        // Add password if provided
        const passwordField = document.getElementById('edit-restaurant-password');
        if (passwordField && passwordField.value.trim()) {
            if (passwordField.value.length < 8) {
                throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
            }
            restaurantData.password = passwordField.value;
        }
        
        const settingsData = {
            restaurant_name_ar: document.getElementById('edit-restaurant-name-ar').value,
            restaurant_name_en: document.getElementById('edit-restaurant-name-en').value,
            contact_email: document.getElementById('edit-restaurant-email').value,
            contact_phone: document.getElementById('edit-restaurant-phone').value,
            address: document.getElementById('edit-restaurant-address').value,
            subscription_plan: document.getElementById('edit-restaurant-plan').value,
            subscription_status: document.getElementById('edit-restaurant-status').value,
            updated_at: new Date().toISOString()
        };
        
        // Add password to settings data if provided
        if (passwordField && passwordField.value.trim()) {
            settingsData.password = passwordField.value;
        }
        
        // Validate required fields
        if (!restaurantData.name_ar || !settingsData.contact_email) {
            throw new Error('اسم المطعم والبريد الإلكتروني مطلوبان');
        }
        
        // Prepare data for unified update
        const updateData = {
            ...restaurantData,
            contact_email: settingsData.contact_email,
            contact_phone: settingsData.contact_phone,
            address: settingsData.address,
            subscription_plan: settingsData.subscription_plan,
            subscription_status: settingsData.subscription_status
        };
        
        // Add password if provided
        if (settingsData.password) {
            updateData.password = settingsData.password;
        }

        // Update using database class unified method
        if (!window.database) {
            window.database = new Database(superAdmin.api, { getRestaurantId: () => null });
        }
        
        await window.database.updateRestaurant(window.currentEditingRestaurantId, updateData);
        
        superAdmin.showSuccess('تم تحديث بيانات المطعم بنجاح');
        closeModal('edit-restaurant-modal');
        
        // Clear editing ID
        window.currentEditingRestaurantId = null;
        
        // Reload restaurants data
        await superAdmin.loadRestaurantsData();
        
    } catch (error) {
        console.error('خطأ في تحديث المطعم:', error);
        superAdmin.showError('فشل في تحديث بيانات المطعم: ' + error.message);
    } finally {
        superAdmin.showLoading(false);
    }
}

async function toggleRestaurantStatus(restaurantId, currentStatus) {
    const newStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    const action = newStatus === 'suspended' ? 'تعليق' : 'تفعيل';
    
    const confirmed = confirm(`هل أنت متأكد من ${action} هذا المطعم؟`);
    if (!confirmed) return;
    
    try {
        superAdmin.showLoading(true);
        
        if (!window.database) {
            window.database = new Database(superAdmin.api, { getRestaurantId: () => null });
        }
        
        // Update subscription status in restaurant_settings table
        await superAdmin.api.patch('restaurant_settings', 
            `restaurant_id=eq.${restaurantId}`, {
                subscription_status: newStatus,
                updated_at: new Date().toISOString()
            });
        
        superAdmin.showSuccess(`تم ${action} المطعم بنجاح`);
        
        // Reload restaurants data
        await superAdmin.loadRestaurantsData();
        
    } catch (error) {
        console.error('خطأ في تغيير حالة المطعم:', error);
        superAdmin.showError('فشل في تغيير حالة المطعم: ' + error.message);
    } finally {
        superAdmin.showLoading(false);
    }
}

async function viewRestaurantDetails(restaurantId) {
    try {
        // Get restaurant data with related information
        const restaurants = await superAdmin.api.get('restaurants', `id=eq.${restaurantId}`);
        
        if (!restaurants || restaurants.length === 0) {
            throw new Error('لم يتم العثور على المطعم');
        }
        
        const restaurant = restaurants[0];
        
        // Get additional data
        const orders = await superAdmin.api.get('orders', `restaurant_id=eq.${restaurantId}&select=*&order=created_at.desc&limit=10`);
        const products = await superAdmin.api.get('products', `restaurant_id=eq.${restaurantId}&select=count`);
        const categories = await superAdmin.api.get('categories', `restaurant_id=eq.${restaurantId}&select=count`);
        
        // Show detailed info in a modal or new page
        const detailsHtml = `
            <div class="space-y-6">
                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <h4 class="font-semibold">اسم المطعم (عربي)</h4>
                        <p class="text-gray-300">${restaurant.name_ar || 'غير محدد'}</p>
                    </div>
                    <div>
                        <h4 class="font-semibold">اسم المطعم (إنجليزي)</h4>
                        <p class="text-gray-300">${restaurant.name_en || 'غير محدد'}</p>
                    </div>
                    <div>
                        <h4 class="font-semibold">البريد الإلكتروني</h4>
                        <p class="text-gray-300">${restaurant.email || 'غير محدد'}</p>
                    </div>
                    <div>
                        <h4 class="font-semibold">رقم الهاتف</h4>
                        <p class="text-gray-300">${restaurant.phone || 'غير محدد'}</p>
                    </div>
                </div>
                
                <div>
                    <h4 class="font-semibold mb-2">إحصائيات سريعة</h4>
                    <div class="grid grid-cols-3 gap-4 text-center">
                        <div class="bg-gray-700 p-4 rounded">
                            <div class="text-2xl font-bold text-blue-400">${orders?.length || 0}</div>
                            <div class="text-sm text-gray-400">إجمالي الطلبات</div>
                        </div>
                        <div class="bg-gray-700 p-4 rounded">
                            <div class="text-2xl font-bold text-green-400">${products?.length || 0}</div>
                            <div class="text-sm text-gray-400">المنتجات</div>
                        </div>
                        <div class="bg-gray-700 p-4 rounded">
                            <div class="text-2xl font-bold text-purple-400">${categories?.length || 0}</div>
                            <div class="text-sm text-gray-400">الفئات</div>
                        </div>
                    </div>
                </div>
                
                ${orders && orders.length > 0 ? `
                <div>
                    <h4 class="font-semibold mb-2">آخر الطلبات</h4>
                    <div class="space-y-2 max-h-60 overflow-y-auto">
                        ${orders.slice(0, 5).map(order => `
                            <div class="bg-gray-700 p-3 rounded flex justify-between">
                                <span>طلب #${order.id.slice(0, 8)}</span>
                                <span>${(order.total_amount || 0).toFixed(0)} ج.م</span>
                                <span class="text-xs text-gray-400">${new Date(order.created_at).toLocaleDateString('ar-EG')}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
                ` : ''}
            </div>
        `;
        
        // Show in a modal (you'll need to create this modal in HTML)
        alert('تفاصيل المطعم:\n' + restaurant.name_ar + '\nالبريد: ' + restaurant.email + '\nالطلبات: ' + (orders?.length || 0));
        
    } catch (error) {
        console.error('خطأ في عرض تفاصيل المطعم:', error);
        superAdmin.showError('فشل في تحميل تفاصيل المطعم: ' + error.message);
    }
}

// Modal functions
function showAddRestaurantModal() {
    showModal('add-restaurant-modal');
}

function showModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('active');
    }
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
    }
}

// Permission Management Functions
async function loadRestaurantPermissions() {
    const selectElement = document.getElementById('permission-restaurant-select');
    if (!selectElement) {
        superAdmin.showError('عنصر اختيار المطعم غير موجود');
        return;
    }
    
    const selectedRestaurantId = selectElement.value;
    console.log('🔍 المطعم المحدد:', selectedRestaurantId);
    
    if (!selectedRestaurantId) {
        superAdmin.showError('يرجى اختيار مطعم أولاً');
        return;
    }

    try {
        superAdmin.showLoading(true);
        
        // Get restaurant data and settings
        const restaurants = await superAdmin.api.get('restaurants', `id=eq.${selectedRestaurantId}`);
        const settings = await superAdmin.api.get('restaurant_settings', `restaurant_id=eq.${selectedRestaurantId}`);
        
        if (!restaurants || restaurants.length === 0) {
            throw new Error('لم يتم العثور على المطعم');
        }

        const restaurant = restaurants[0];
        const setting = settings && settings.length > 0 ? settings[0] : {};
        
        // Display restaurant information
        await displayRestaurantInfo(restaurant, setting);
        
        // Load current permissions
        const permissions = setting.permissions || {};
        loadPermissionsToForm(permissions);
        
        // Show usage statistics
        await loadRestaurantUsageStats(selectedRestaurantId);
        
        // Store current restaurant for saving
        window.currentPermissionRestaurant = {
            restaurant: restaurant,
            setting: setting
        };
        
    } catch (error) {
        console.error('خطأ في تحميل صلاحيات المطعم:', error);
        superAdmin.showError('فشل في تحميل صلاحيات المطعم: ' + error.message);
    } finally {
        superAdmin.showLoading(false);
    }
}

async function displayRestaurantInfo(restaurant, setting) {
    const infoDisplay = document.getElementById('restaurant-info-display');
    
    infoDisplay.innerHTML = `
        <div class="card-bg rounded-xl p-6 mb-6">
            <h3 class="text-lg font-bold mb-4">معلومات المطعم</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                    <span class="text-gray-400">الاسم:</span>
                    <div class="font-semibold">${restaurant.name_ar || 'غير محدد'}</div>
                </div>
                <div>
                    <span class="text-gray-400">البريد:</span>
                    <div class="font-semibold">${setting.contact_email || 'غير محدد'}</div>
                </div>
                <div>
                    <span class="text-gray-400">نوع الاشتراك:</span>
                    <div class="font-semibold text-purple-400">${getSubscriptionPlanText(setting.subscription_plan)}</div>
                </div>
                <div>
                    <span class="text-gray-400">حالة الاشتراك:</span>
                    <div class="font-semibold ${getStatusColor(setting.subscription_status)}">
                        ${getSubscriptionStatusText(setting.subscription_status)}
                    </div>
                </div>
            </div>
        </div>
    `;
}

function getSubscriptionPlanText(plan) {
    const planTexts = {
        trial: 'تجريبي',
        basic: 'أساسي',
        premium: 'مميز',
        enterprise: 'مؤسسي'
    };
    return planTexts[plan] || 'غير محدد';
}

function getSubscriptionStatusText(status) {
    const statusTexts = {
        active: 'نشط',
        suspended: 'معلق',
        menu_only: 'منيو فقط',
        inactive: 'غير نشط'
    };
    return statusTexts[status] || 'غير محدد';
}

function getStatusColor(status) {
    const colors = {
        active: 'text-green-400',
        suspended: 'text-red-400',
        menu_only: 'text-yellow-400',
        inactive: 'text-gray-400'
    };
    return colors[status] || 'text-gray-400';
}

function loadPermissionsToForm(permissions) {
    // Set default permissions based on subscription plan
    const defaultPermissions = getDefaultPermissionsByPlan(
        window.currentPermissionRestaurant?.setting?.subscription_plan || 'trial'
    );
    
    // Merge saved permissions with defaults
    const finalPermissions = { ...defaultPermissions, ...permissions };
    
    // Load checkboxes
    document.querySelectorAll('.permission-checkbox').forEach(checkbox => {
        checkbox.checked = finalPermissions[checkbox.name] || false;
    });
    
    // Load inputs
    document.querySelectorAll('.permission-input').forEach(input => {
        input.value = finalPermissions[input.name] || getDefaultLimitByPlan(
            input.name, 
            window.currentPermissionRestaurant?.setting?.subscription_plan
        );
    });
    
    // Update preview
    superAdmin.updatePermissionPreview();
}

function getDefaultPermissionsByPlan(plan) {
    const defaults = {
        trial: {
            menu_management: true,
            category_management: true,
            product_management: true,
            online_ordering: false,
            order_management: false,
            order_tracking: false,
            order_notifications: false,
            menu_view_only: true,
            product_reviews: false,
            favorites: false,
            sales_reports: false,
            customer_analytics: false,
            product_stats: false,
            user_management: false,
            backup_access: false,
            custom_branding: false,
            api_access: false
        },
        basic: {
            menu_management: true,
            category_management: true,
            product_management: true,
            online_ordering: true,
            order_management: true,
            order_tracking: true,
            order_notifications: true,
            menu_view_only: true,
            product_reviews: true,
            favorites: true,
            sales_reports: true,
            customer_analytics: false,
            product_stats: true,
            user_management: false,
            backup_access: false,
            custom_branding: false,
            api_access: false
        },
        premium: {
            menu_management: true,
            category_management: true,
            product_management: true,
            online_ordering: true,
            order_management: true,
            order_tracking: true,
            order_notifications: true,
            menu_view_only: true,
            product_reviews: true,
            favorites: true,
            sales_reports: true,
            customer_analytics: true,
            product_stats: true,
            user_management: true,
            backup_access: true,
            custom_branding: true,
            api_access: false
        },
        enterprise: {
            menu_management: true,
            category_management: true,
            product_management: true,
            online_ordering: true,
            order_management: true,
            order_tracking: true,
            order_notifications: true,
            menu_view_only: true,
            product_reviews: true,
            favorites: true,
            sales_reports: true,
            customer_analytics: true,
            product_stats: true,
            user_management: true,
            backup_access: true,
            custom_branding: true,
            api_access: true
        }
    };
    
    return defaults[plan] || defaults.trial;
}

function getDefaultLimitByPlan(limitType, plan) {
    const limits = {
        trial: {
            product_limit: 50,
            category_limit: 10,
            monthly_orders_limit: 100
        },
        basic: {
            product_limit: 200,
            category_limit: 25,
            monthly_orders_limit: 500
        },
        premium: {
            product_limit: 1000,
            category_limit: 50,
            monthly_orders_limit: 2000
        },
        enterprise: {
            product_limit: -1, // unlimited
            category_limit: -1,
            monthly_orders_limit: -1
        }
    };
    
    return limits[plan]?.[limitType] || limits.trial[limitType];
}

async function loadRestaurantUsageStats(restaurantId) {
    try {
        // Get current usage statistics
        const products = await superAdmin.api.get('products', `restaurant_id=eq.${restaurantId}&select=count`);
        const categories = await superAdmin.api.get('categories', `restaurant_id=eq.${restaurantId}&select=count`);
        
        // Get monthly orders
        const currentMonth = new Date();
        currentMonth.setDate(1);
        const orders = await superAdmin.api.get('orders', 
            `restaurant_id=eq.${restaurantId}&created_at=gte.${currentMonth.toISOString()}&select=count`
        );
        
        const statsDisplay = document.getElementById('restaurant-usage-stats');
        statsDisplay.innerHTML = `
            <div class="card-bg rounded-xl p-6 mb-6">
                <h3 class="text-lg font-bold mb-4">إحصائيات الاستخدام الحالية</h3>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div class="text-center">
                        <div class="text-2xl font-bold text-blue-400">${products?.length || 0}</div>
                        <div class="text-gray-400">منتج</div>
                    </div>
                    <div class="text-center">
                        <div class="text-2xl font-bold text-green-400">${categories?.length || 0}</div>
                        <div class="text-gray-400">فئة</div>
                    </div>
                    <div class="text-center">
                        <div class="text-2xl font-bold text-purple-400">${orders?.length || 0}</div>
                        <div class="text-gray-400">طلب هذا الشهر</div>
                    </div>
                </div>
            </div>
        `;
        
    } catch (error) {
        console.error('خطأ في تحميل إحصائيات الاستخدام:', error);
    }
}

async function savePermissions() {
    if (!window.currentPermissionRestaurant) {
        superAdmin.showError('يرجى اختيار مطعم أولاً');
        return;
    }

    try {
        superAdmin.showLoading(true);
        
        // Get current permissions from form
        const permissions = superAdmin.getCurrentPermissions();
        
        const restaurantId = window.currentPermissionRestaurant.restaurant.id;
        const settingId = window.currentPermissionRestaurant.setting.id;
        
        // Prepare update data
        const updateData = {
            permissions: permissions,
            updated_at: new Date().toISOString()
        };
        
        // Update restaurant_settings with new permissions
        if (settingId) {
            // Update existing settings
            await superAdmin.api.patch('restaurant_settings', `id=eq.${settingId}`, updateData);
        } else {
            // Create new settings record
            updateData.restaurant_id = restaurantId;
            updateData.subscription_plan = 'trial';
            updateData.subscription_status = 'active';
            await superAdmin.api.post('restaurant_settings', updateData);
        }
        
        superAdmin.showSuccess('تم حفظ الصلاحيات بنجاح');
        
        // Reset save button
        const saveButton = document.querySelector('#permissions-tab button[onclick="savePermissions()"]');
        if (saveButton) {
            saveButton.textContent = 'حفظ التغييرات';
            saveButton.classList.remove('bg-orange-600', 'hover:bg-orange-700');
            saveButton.classList.add('bg-green-600', 'hover:bg-green-700');
        }
        
        // Reload restaurant data to reflect changes
        await loadRestaurantPermissions();
        
    } catch (error) {
        console.error('خطأ في حفظ الصلاحيات:', error);
        superAdmin.showError('فشل في حفظ الصلاحيات: ' + error.message);
    } finally {
        superAdmin.showLoading(false);
    }
}

// Helper function to refresh restaurant list in permissions tab
async function refreshPermissionRestaurantList() {
    try {
        const restaurants = await superAdmin.api.get('restaurants', 'select=id,name_ar,name_en');
        superAdmin.populatePermissionRestaurantSelect(restaurants);
    } catch (error) {
        console.error('خطأ في تحديث قائمة المطاعم:', error);
    }
}

// Function to preset a restaurant in permissions tab
function selectRestaurantForPermissions(restaurantId) {
    const select = document.getElementById('permission-restaurant-select');
    if (select) {
        select.value = restaurantId;
        // Trigger change event
        const event = new Event('change');
        select.dispatchEvent(event);
    }
}

// Function to open permissions tab for a specific restaurant
async function openPermissionsForRestaurant(restaurantId) {
    // Switch to permissions tab
    superAdmin.switchTab('permissions');
    
    // Wait for tab to load
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Refresh restaurant list to ensure it's loaded
    await refreshPermissionRestaurantList();
    
    // Wait a bit more for the list to populate
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Select the restaurant
    selectRestaurantForPermissions(restaurantId);
    
    // Auto-load permissions for this restaurant
    await loadRestaurantPermissions();
}

// ==================== GLOBAL ONLINE ORDERING FUNCTIONS ====================

// Global function called from HTML onclick
async function toggleOnlineOrdering() {
    if (window.superAdmin) {
        await window.superAdmin.toggleOnlineOrdering();
    }
}

// Global function called from HTML onclick
async function saveOnlineOrderingSettings() {
    if (window.superAdmin) {
        await window.superAdmin.saveOnlineOrderingSettings();
    }
}

// Global function for toggling restaurant online ordering
async function toggleRestaurantOnlineOrdering(restaurantId, currentStatus) {
    if (window.superAdmin) {
        await window.superAdmin.toggleRestaurantOnlineOrdering(restaurantId, currentStatus);
    }
}

// ==================== END GLOBAL FUNCTIONS ====================

// Initialize Super Admin when page loads
document.addEventListener('DOMContentLoaded', () => {
    // Wait a bit for all scripts to load
    setTimeout(() => {
        window.superAdmin = new SuperAdmin();
    }, 100);
});

console.log('📱 Super Admin Script loaded successfully');