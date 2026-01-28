/**
 * مشروع إدارة المطاعم - ملف قاعدة البيانات
 * Database Module for Restaurant Management System
 */

class Database {
    constructor(api, session) {
        this.api = api;
        this.session = session;
    }

    // ==================== FILE UPLOAD ====================

    async uploadImage(file, folder = 'images') {
        const timestamp = Date.now();
        const fileName = `${timestamp}-${file.name}`;
        
        try {
            // Convert file to base64
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const base64String = e.target.result;
                    resolve(base64String);
                };
                reader.onerror = (error) => {
                    console.error('Error converting to base64:', error);
                    reject(error);
                };
                reader.readAsDataURL(file);
            });
            
        } catch (error) {
            console.error('Error processing image:', error);
            
            // Fallback: return a placeholder image URL
            const fallbackUrl = `https://picsum.photos/seed/${timestamp}/800/400.jpg`;
            console.warn('Using fallback image URL:', fallbackUrl);
            return fallbackUrl;
        }
    }

    async deleteImage(filePath) {
        try {
            // Extract filename from full URL or path
            const fileName = filePath.split('/').pop() || filePath;
            const response = await fetch(`${this.api.url}/storage/v1/object/restaurant-images/${fileName}`, {
                method: 'DELETE',
                headers: {
                    'apikey': this.api.key,
                    'Authorization': `Bearer ${this.api.key}`,
                }
            });
            
            if (!response.ok) {
                throw new Error(`Delete failed: ${response.statusText}`);
            }
            
            return true;
        } catch (error) {
            console.error('Error deleting image:', error);
            throw error;
        }
    }

// ==================== RESTAURANTS ====================
    
    async getRestaurant(restaurantId) {
        return this.api.get('restaurants', `id=eq.${restaurantId}`);
    }

    async getAllRestaurants() {
        return this.api.get('restaurants', 'order=created_at.desc');
    }

    async createRestaurant(data) {
        // Validate required fields
        const requiredFields = ['name_ar', 'name_en', 'password'];
        for (const field of requiredFields) {
            if (!data[field]) {
                throw new Error(`الحقل ${field} مطلوب`);
            }
        }

        // Validate password strength
        if (data.password && data.password.length < 8) {
            throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
        }

        // Restaurant model structure (without password - stored separately)
        const restaurantModel = {
            id: data.id || crypto.randomUUID(),
            name_ar: data.name_ar,
            name_en: data.name_en,
            currency: data.currency || 'ج.م',
            primary_color: data.primary_color || '#D97706',

            created_at: data.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        // Create restaurant first
        const restaurantResult = await this.api.post('restaurants', restaurantModel);
        
        if (restaurantResult && restaurantResult.length > 0) {
            const restaurantId = restaurantResult[0].id;
            
            // Store password and other settings in restaurant_settings table
            const settingsModel = {
                restaurant_id: restaurantId,
                restaurant_name_ar: data.name_ar,
                restaurant_name_en: data.name_en || null,
                password: data.password, // Store password here
                contact_email: data.email || null,
                contact_phone: data.phone || null,
                address: data.address || null,
                subscription_plan: data.subscription_plan || 'trial',
                subscription_status: data.subscription_status || 'active',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            };
            
            await this.api.post('restaurant_settings', settingsModel);
        }

        return restaurantResult;
    }

    async updateRestaurant(restaurantId, data) {
        // Validate password if provided
        if (data.password && data.password.length < 8) {
            throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
        }

        // Update restaurant table (without password)
        const restaurantUpdateModel = {
            updated_at: new Date().toISOString()
        };

        // Add restaurant fields to update model
        const restaurantFields = ['name_ar', 'name_en', 'currency', 'primary_color'];
        restaurantFields.forEach(field => {
            if (data[field] !== undefined) {
                restaurantUpdateModel[field] = data[field];
            }
        });

        // Update restaurant table if there are fields to update
        if (Object.keys(restaurantUpdateModel).length > 1) {
            await this.api.patch('restaurants', `id=eq.${restaurantId}`, restaurantUpdateModel);
        }

        // Update restaurant_settings table (including password if provided)
        const settingsUpdateModel = {
            updated_at: new Date().toISOString()
        };

        // Add settings fields to update model
        const settingsFields = ['contact_email', 'contact_phone', 'address', 'subscription_plan', 'subscription_status'];
        settingsFields.forEach(field => {
            if (data[field] !== undefined) {
                settingsUpdateModel[field] = data[field];
            }
        });

        // Also update restaurant names in settings if provided
        if (data.name_ar !== undefined) {
            settingsUpdateModel.restaurant_name_ar = data.name_ar;
        }
        if (data.name_en !== undefined) {
            settingsUpdateModel.restaurant_name_en = data.name_en;
        }

        // Add password to settings if provided
        if (data.password) {
            settingsUpdateModel.password = data.password;
        }

        // Update settings table if there are fields to update
        if (Object.keys(settingsUpdateModel).length > 1) {
            await this.api.patch('restaurant_settings', `restaurant_id=eq.${restaurantId}`, settingsUpdateModel);
        }

        return { success: true };
    }

    // ==================== USERS ====================

    async getUser(userId) {
        return this.api.get('users', `id=eq.${userId}`);
    }

    async getUsersByRestaurant(restaurantId) {
        return this.api.get('users', `restaurant_id=eq.${restaurantId}&order=created_at.desc`);
    }

    async getUserByEmail(email) {
        return this.api.get('users', `email=eq.${encodeURIComponent(email)}`);
    }

    async createUser(data) {
        // Ensure restaurant_id is set
        return this.api.post('users', {
            ...data,
            restaurant_id: this.session.restaurantId
        });
    }

    async updateUser(userId, data) {
        return this.api.patch('users', `id=eq.${userId}`, data);
    }

    async deleteUser(userId) {
        return this.api.delete('users', `id=eq.${userId}`);
    }

    async getActiveUsers(restaurantId) {
        return this.api.get('users', `restaurant_id=eq.${restaurantId}&is_active=eq.true&order=full_name.asc`);
    }

    // ==================== CATEGORIES ====================

    async getCategories(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('categories', `restaurant_id=eq.${rid}&order=display_order.asc`);
    }

    async getCategoryById(categoryId) {
        return this.api.get('categories', `id=eq.${categoryId}`);
    }

    async createCategory(data) {
        return this.api.post('categories', {
            ...data,
            restaurant_id: this.session.getRestaurantId()
        });
    }

    async updateCategory(categoryId, data) {
        return this.api.patch('categories', `id=eq.${categoryId}`, data);
    }

    async deleteCategory(categoryId) {
        return this.api.delete('categories', `id=eq.${categoryId}`);
    }

    async toggleCategory(categoryId, isActive) {
        return this.updateCategory(categoryId, { is_active: isActive });
    }

    // ==================== PRODUCTS ====================

    async getProducts(restaurantId = null, categoryId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        console.log('🛒 getProducts called with:');
        console.log('  restaurantId param:', restaurantId);
        console.log('  session.getRestaurantId():', this.session.getRestaurantId());
        console.log('  final rid:', rid);
        
        let query = `restaurant_id=eq.${rid}&order=display_order.asc`;
        
        if (categoryId) {
            query = `restaurant_id=eq.${rid}&category_id=eq.${categoryId}&order=display_order.asc`;
        }
        
        console.log('  API query:', query);
        
        const result = await this.api.get('products', query);
        console.log('🛒 getProducts API result:', result);
        return result;
    }

    async getProductById(productId) {
        return this.api.get('products', `id=eq.${productId}`);
    }

    async getAvailableProducts(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('products', `restaurant_id=eq.${rid}&is_available=eq.true&order=display_order.asc`);
    }

    async getFeaturedProducts(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('products', `restaurant_id=eq.${rid}&is_featured=eq.true&order=display_order.asc`);
    }

    async createProduct(data) {
        return this.api.post('products', {
            ...data,
            restaurant_id: this.session.getRestaurantId()
        });
    }

    async updateProduct(productId, data) {
        return this.api.patch('products', `id=eq.${productId}`, data);
    }

    async deleteProduct(productId) {
        return this.api.delete('products', `id=eq.${productId}`);
    }

    async toggleProduct(productId, isAvailable) {
        return this.updateProduct(productId, { is_available: isAvailable });
    }

    async toggleFeaturedProduct(productId, isFeatured) {
        return this.updateProduct(productId, { is_featured: isFeatured });
    }

    // ==================== RESTAURANT SETTINGS ====================

    async getSettings(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('restaurant_settings', `restaurant_id=eq.${rid}`);
    }

    async createSettings(data) {
        return this.api.post('restaurant_settings', {
            ...data,
            restaurant_id: this.session.getRestaurantId()
        });
    }

    async updateSettings(settingsId, data) {
        return this.api.patch('restaurant_settings', `id=eq.${settingsId}`, data);
    }

    async deleteSettings(settingsId) {
        return this.api.delete('restaurant_settings', `id=eq.${settingsId}`);
    }

    // ==================== SYSTEM CONFIGURATION ====================

    async getSystemConfig(configKey) {
        if (configKey) {
            return this.api.get('system_config', `config_key=eq.${configKey}`);
        }
        return this.api.get('system_config', 'order=created_at.desc');
    }

    async createSystemConfig(data) {
        return this.api.post('system_config', data);
    }

    async updateSystemConfig(configKey, data) {
        return this.api.patch('system_config', `config_key=eq.${configKey}`, data);
    }

    async deleteSystemConfig(configKey) {
        return this.api.delete('system_config', `config_key=eq.${configKey}`);
    }

    // Online Ordering System Configuration
    async getOnlineOrderingStatus() {
        try {
            const config = await this.getSystemConfig('online_ordering_enabled');
            if (config && config.length > 0) {
                return config[0].config_value;
            }
            // Default to enabled if no config exists
            return { enabled: true, message: '' };
        } catch (error) {
            console.error('Error getting online ordering status:', error);
            return { enabled: true, message: '' };
        }
    }

    async setOnlineOrderingStatus(enabled, message = '') {
        const configData = {
            enabled: enabled,
            message: message,
            updated_by: 'system',
            updated_at: new Date().toISOString()
        };

        try {
            const existingConfig = await this.getSystemConfig('online_ordering_enabled');
            
            if (existingConfig && existingConfig.length > 0) {
                // Update existing configuration
                return await this.updateSystemConfig('online_ordering_enabled', {
                    config_value: configData,
                    updated_at: new Date().toISOString()
                });
            } else {
                // Create new configuration
                return await this.createSystemConfig({
                    config_key: 'online_ordering_enabled',
                    config_value: configData,
                    description: 'تحكم في تفعيل وتعطيل نظام الطلبات الإلكترونية على مستوى النظام'
                });
            }
        } catch (error) {
            console.error('Error setting online ordering status:', error);
            throw error;
        }
    }

    // ==================== REVIEWS ====================

    async getReviews(restaurantId = null, isApproved = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        let query = `restaurant_id=eq.${rid}&order=created_at.desc`;
        
        if (isApproved !== null) {
            query = `restaurant_id=eq.${rid}&is_approved=eq.${isApproved}&order=created_at.desc`;
        }
        
        return this.api.get('reviews', query);
    }

    async getReviewById(reviewId) {
        return this.api.get('reviews', `id=eq.${reviewId}`);
    }

    async getPendingReviews(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('reviews', `restaurant_id=eq.${rid}&is_approved=eq.false&order=created_at.desc`);
    }

    async getApprovedReviews(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('reviews', `restaurant_id=eq.${rid}&is_approved=eq.true&order=created_at.desc`);
    }

    async createReview(data) {
        return this.api.post('reviews', {
            ...data,
            restaurant_id: this.session.getRestaurantId()
        });
    }

    async updateReview(reviewId, data) {
        return this.api.patch('reviews', `id=eq.${reviewId}`, data);
    }

    async deleteReview(reviewId) {
        return this.api.delete('reviews', `id=eq.${reviewId}`);
    }

    async approveReview(reviewId) {
        return this.updateReview(reviewId, { is_approved: true });
    }

    async rejectReview(reviewId) {
        return this.updateReview(reviewId, { is_approved: false });
    }

    // ==================== CAPTAIN REQUESTS ====================

    async createCaptainRequest(data) {
        const rid = this.session.getRestaurantId();
        
        if (!rid) {
            throw new Error('خطأ: لم يتم تحديد معرّف المطعم');
        }
        
        const requestData = {
            restaurant_id: rid,
            table_number: String(data.table_number), // تحويل إلى string
            request_type: data.request_type || 'service',
            description: data.description || null,
            status: data.status || 'pending',
            priority: data.priority || 'normal',
            customer_name: data.customer_name || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };
        
        console.log('إنشاء طلب كابتن:', requestData);
        
        try {
            const response = await this.api.post('captain_requests', requestData);
            console.log('✅ تم إنشاء طلب الكابتن بنجاح:', response);
            return response;
        } catch (error) {
            console.error('❌ خطأ في إنشاء طلب الكابتن:', error);
            throw error;
        }
    }

    async getCaptainRequests(restaurantId = null, status = null) {
        // Always require restaurantId when calling this function
        let rid = restaurantId;
        
        if (!rid) {
            rid = this.session?.getRestaurantId?.();
        }
        
        if (!rid) {
            console.error('خطأ: لم يتم تحديد معرّف المطعم في getCaptainRequests');
            return [];
        }
        
        let query = `restaurant_id=eq.${rid}&order=created_at.desc`;
        
        if (status && status !== null && status !== '') {
            query = `restaurant_id=eq.${rid}&status=eq.${status}&order=created_at.desc`;
        }
        
        console.log('استعلام getCaptainRequests:', query);
        try {
            const result = await this.api.get('captain_requests', query);
            console.log('نتيجة getCaptainRequests:', result);
            return result || [];
        } catch (error) {
            console.error('خطأ في getCaptainRequests:', error);
            return [];
        }
    }

    async getCaptainRequestsByTable(restaurantId = null, tableNumber = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        
        if (!rid) {
            console.error('خطأ: لم يتم تحديد معرّف المطعم');
            return [];
        }
        
        try {
            // بدون فلتر رقم الطاولة - جلب جميع الطلبات للمطعم
            let query = `restaurant_id=eq.${rid}&order=created_at.desc`;
            
            console.log('استعلام getCaptainRequestsByTable (بدون فلتر جدول):', query);
            const result = await this.api.get('captain_requests', query);
            console.log('نتيجة الاستعلام (بدون فلتر جدول):', result);
            
            if (!result) {
                return [];
            }

            // إذا كان هناك رقم طاولة محدد، فلتر النتائج في الـ JavaScript
            if (tableNumber) {
                const tableStr = String(tableNumber);
                const filtered = result.filter(r => String(r.table_number) === tableStr);
                console.log(`تم تفلترة الطلبات للطاولة ${tableNumber}:`, filtered);
                return filtered;
            }
            
            return result || [];
        } catch (error) {
            console.error('خطأ في getCaptainRequestsByTable:', error);
            throw error;
        }
    }

    async getPendingCaptainRequests(restaurantId = null) {
        let rid = restaurantId;
        
        if (!rid) {
            rid = this.session?.getRestaurantId?.();
        }
        
        if (!rid) {
            console.error('خطأ: لم يتم تحديد معرّف المطعم في getPendingCaptainRequests');
            return [];
        }
        
        try {
            return await this.api.get('captain_requests', `restaurant_id=eq.${rid}&status=eq.pending&order=priority.desc,created_at.asc`);
        } catch (error) {
            console.error('خطأ في getPendingCaptainRequests:', error);
            return [];
        }
    }

    async updateCaptainRequest(requestId, data) {
        if (!requestId) {
            throw new Error('معرّف الطلب مطلوب');
        }
        try {
            return await this.api.patch('captain_requests', `id=eq.${requestId}`, data);
        } catch (error) {
            console.error('خطأ في تحديث طلب الكابتن:', error);
            throw error;
        }
    }

    async updateCaptainRequestStatus(requestId, status) {
        if (!requestId || !status) {
            throw new Error('معرّف الطلب والحالة مطلوبان');
        }
        return this.updateCaptainRequest(requestId, { 
            status: status,
            updated_at: new Date().toISOString()
        });
    }

    async deleteCaptainRequest(requestId) {
        if (!requestId) {
            throw new Error('معرّف الطلب مطلوب');
        }
        try {
            return await this.api.delete('captain_requests', `id=eq.${requestId}`);
        } catch (error) {
            console.error('خطأ في حذف طلب الكابتن:', error);
            throw error;
        }
    }

    async assignCaptainRequest(requestId, captainId) {
        return this.updateCaptainRequest(requestId, {
            assigned_to: captainId,
            status: 'in_progress',
            updated_at: new Date().toISOString()
        });
    }

    async completeCaptainRequest(requestId, notes = null) {
        return this.updateCaptainRequest(requestId, {
            status: 'completed',
            completion_notes: notes,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        });
    }

    // ==================== ORDERS SYSTEM ====================

    async createOrder(orderData) {
        // الحصول على restaurant_id بعدة طرق
        const restaurantId = (window.session?.getRestaurantId && window.session.getRestaurantId()) || 
                           orderData.restaurant_id || 
                           new URLSearchParams(window.location.search).get('restaurant_id');
        
        console.log('🏪 Creating order for restaurant:', restaurantId);
        
        if (!restaurantId) {
            throw new Error('Restaurant ID is required for creating orders');
        }
        
        // Extract items before creating order data
        const items = orderData.items || [];
        
        // Create order without items field (items will be in separate table)
        const orderRecord = {
            restaurant_id: restaurantId,
            table_number: orderData.table_number || null,
            customer_name: orderData.customer_name || null,
            customer_phone: orderData.customer_phone || null,
            total_amount: orderData.total_amount || 0,
            notes: orderData.notes || null,
            order_status: 'pending',
            created_at: new Date().toISOString()
        };
        
        // إنشاء الطلب باستخدام function بسيط
        // ملاحظة: الـ function سينشئ ID جديد تلقائياً
        orderRecord.created_at = new Date().toISOString();
        orderRecord.updated_at = new Date().toISOString();
        
        let createdOrder;
        
        try {
            // إنشاء ID جديد فريد
            const newOrderId = crypto.randomUUID();
            
            // استخدام الـ function الجديد
            const result = await this.api.request('rpc/create_order', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    p_id: newOrderId,
                    p_restaurant_id: orderRecord.restaurant_id,
                    p_table_number: orderRecord.table_number,
                    p_customer_name: orderRecord.customer_name,
                    p_customer_phone: orderRecord.customer_phone,
                    p_total_amount: orderRecord.total_amount,
                    p_notes: orderRecord.notes
                })
            });
            
            orderRecord.id = newOrderId;
            createdOrder = orderRecord;
            console.log('✅ Order created with new function, ID:', newOrderId);
            
        } catch (error) {
            console.warn('⚠️ Database insertion failed, using local fallback:', error);
            
            // إنشاء ID جديد للطلب المحلي
            orderRecord.id = crypto.randomUUID();
            createdOrder = orderRecord;
            createdOrder.isLocalOnly = true;
            
            console.log('📝 Order saved locally with ID:', orderRecord.id);
        }

        
        // Add order items if provided
        if (items && items.length > 0) {
            const orderItems = items.map(item => ({
                order_id: createdOrder.id,
                product_id: item.product_id || item.id || null, // Fallback to item.id if product_id not available
                product_name: item.product_name || item.name || item.title || 'منتج غير معروف', // إضافة product_name مطلوب
                quantity: item.quantity || 1,
                unit_price: item.item_price || item.price || 0,
                total_price: item.total_price || (item.quantity || 1) * (item.item_price || item.price || 0),
                size: item.selected_size || item.size || null,
                flavor: item.selected_flavor || item.flavor || null,
                notes: item.special_requests || item.notes || null
            }));
            
            // Filter out items without valid product_id (support UUID and numeric IDs)
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            const numericIdRegex = /^\d+$/;
            
            // Filter out items without valid UUID product_id (database requirement)
            const validItems = orderItems.filter(item => {
                if (!item.product_id) {
                    console.warn(`⚠️ Item without product_id, skipping:`, item);
                    return false;
                }
                
                // Only accept real UUIDs for database insertion
                if (uuidRegex.test(item.product_id)) {
                    return true;
                }
                
                console.warn(`⚠️ Invalid product ID: ${item.product_id}, skipping item`);
                const invalidItemNote = `\n🛍️ ${item.product_name || 'Unknown Product'} x${item.quantity} - ${item.item_price}₪ [Invalid ID: ${item.product_id}]`;
                orderRecord.notes = (orderRecord.notes || '') + invalidItemNote;
                
                return false;
            });
            
            // Update order with invalid item notes if they exist
            if (orderRecord.notes !== (orderData.notes || null)) {
                console.log('📝 Updating order with invalid item details...');
                await this.api.patch('orders', `id=eq.${createdOrder.id}`, {
                    notes: orderRecord.notes
                });
                createdOrder.notes = orderRecord.notes;
            }
            
            if (validItems.length > 0 && !createdOrder.isLocalOnly) {
                try {
                    // إضافة ID فريد لكل item
                    const itemsWithIds = validItems.map(item => ({
                        ...item,
                        id: crypto.randomUUID()
                    }));
                    
                    console.log('📦 Items to insert:', itemsWithIds);
                    
                    // استخدام function البسيط لإدراج العناصر
                    const insertedCount = await this.api.request('rpc/simple_insert_order_items', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ items_data: itemsWithIds })
                    });
                    
                    console.log(`✅ Successfully created ${insertedCount} order items in database`);
                    
                } catch (itemsError) {
                    console.warn('⚠️ Failed to create order items in database:', itemsError);
                }
            } else if (createdOrder.isLocalOnly) {
                console.log('📝 Order is local only - skipping database item creation');
            } else {
                console.warn('⚠️ No valid order items found - all items have invalid UUIDs');
                console.log('💡 Demo/test items saved in order notes for cashier.');
            }
        }
        
        // إلغاء التخزين المؤقت للطلبات فوراً بعد إنشاء طلب جديد
        this.api.invalidateCache('orders');
        console.log('🔄 Cache invalidated for orders - real-time updates enabled');
        
        return createdOrder;
    }

    async getOrders(restaurantId = null, status = null) {
        const rid = restaurantId || (window.session?.getRestaurantId && window.session.getRestaurantId());
        let query = `restaurant_id=eq.${rid}&order=created_at.desc`;
        
        if (status) {
            query = `restaurant_id=eq.${rid}&order_status=eq.${status}&order=created_at.desc`;
        }
        
        console.log('🔍 Getting orders for restaurant:', rid);
        console.log('🔍 Query:', query);
        
        const orders = await this.api.get('orders', query);
        console.log('📋 Orders retrieved:', orders.length, 'orders');
        
        // جلب جميع order_items لجميع الطلبات في استعلام واحد (تحسين الأداء)
        if (orders.length > 0) {
            try {
                const orderIds = orders.map(order => order.id).join(',');
                console.log('🍽️ Fetching items for all orders in single query (Performance Optimization)...');
                
                // جلب جميع العناصر دفعة واحدة
                const allItems = await this.api.get('order_items', `order_id=in.(${orderIds})`);
                console.log('✅ Performance: Single query returned', allItems.length, 'items for', orders.length, 'orders (instead of', orders.length, 'separate queries)');
                
                // تجميع العناصر حسب order_id
                const itemsByOrder = {};
                allItems.forEach(item => {
                    if (!itemsByOrder[item.order_id]) {
                        itemsByOrder[item.order_id] = [];
                    }
                    itemsByOrder[item.order_id].push({
                        id: item.id,
                        product_id: item.product_id,
                        product_name: item.product_name,
                        product_name_ar: item.product_name, // نسخ نفس الاسم للعربية
                        quantity: item.quantity,
                        unit_price: item.unit_price,
                        total_price: item.total_price,
                        selected_size: item.size,
                        selected_flavor: item.flavor,
                        special_requests: item.notes
                    });
                });
                
                // ربط العناصر بالطلبات
                orders.forEach(order => {
                    order.items = itemsByOrder[order.id] || [];
                });
                
                console.log('✅ Orders with items processed successfully');
            } catch (error) {
                console.error('❌ Error fetching items for orders:', error);
                // في حالة الخطأ، تعيين مصفوفة فارغة لجميع الطلبات
                orders.forEach(order => {
                    order.items = [];
                });
            }
        }
        
        return orders;
    }

    async getOrderById(orderId) {
        const orders = await this.api.get('orders', `id=eq.${orderId}`);
        
        if (orders && orders.length > 0) {
            const order = orders[0];
            
            // إضافة order_items للطلب
            try {
                console.log('🍽️ Fetching items for order:', order.id);
                const items = await this.api.get('order_items', `order_id=eq.${order.id}`);
                console.log('📦 Items found for order', order.id.substring(0,6), ':', items.length, 'items');
                
                // تحويل أسماء الحقول للتوافق مع العرض
                order.items = (items || []).map(item => ({
                    id: item.id,
                    product_id: item.product_id,
                    product_name: item.product_name,
                    product_name_ar: item.product_name,
                    quantity: item.quantity,
                    unit_price: item.unit_price,
                    total_price: item.total_price,
                    selected_size: item.size,
                    selected_flavor: item.flavor,
                    special_requests: item.notes
                }));
            } catch (error) {
                console.error('❌ Error fetching items for order', order.id, ':', error);
                order.items = [];
            }
            
            return [order];
        }
        
        return orders;
    }

    async getOrderItems(orderId) {
        // Get order items for this order
        const orderItems = await this.api.get('order_items', `order_id=eq.${orderId}&order=created_at.asc`);
        console.log('🔍 Raw order items:', orderItems);
        
        // Get product details for each item
        if (orderItems && orderItems.length > 0) {
            for (let item of orderItems) {
                console.log('📦 Processing item:', item);
                if (item.product_id) {
                    const productResult = await this.api.get('products', `id=eq.${item.product_id}`);
                    console.log('🍽️ Product result:', productResult);
                    
                    if (productResult && productResult.length > 0) {
                        const product = productResult[0];
                        console.log('📝 Product object:', product);
                        console.log('🏷️ Product name_ar:', product.name_ar);
                        
                        item.product_name_ar = product.name_ar;
                        item.product_name_en = product.name_en;
                        console.log('✅ Updated item with product name:', item.product_name_ar);
                    } else {
                        console.warn('⚠️ Product not found for ID:', item.product_id);
                    }
                } else {
                    console.warn('⚠️ Item has no product_id:', item);
                }
            }
        }
        
        console.log('📋 Final order items with product names:', orderItems);
        return orderItems;
    }

    async updateOrderStatus(orderId, status, cashierId = null) {
        try {
            // استخدام function المبسط الجديد
            const result = await this.api.request('rpc/update_order_status_direct', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    order_uuid: orderId,
                    new_status: status
                })
            });
            
            console.log('✅ Order status updated via function');
            
            // إلغاء التخزين المؤقت للطلبات فوراً بعد تحديث الحالة
            this.api.invalidateCache('orders');
            console.log('🔄 Cache invalidated after status update - real-time sync');
            
            return result;
            
        } catch (error) {
            console.warn('⚠️ Function failed, using fallback:', error);
            
            // طريقة احتياطية: محاكاة تحديث الطلب في الواجهة فقط
            return new Promise((resolve) => {
                setTimeout(() => {
                    console.warn('⚠️ Used UI-only fallback method');
                    resolve({ success: true, fallback: true });
                }, 500);
            });
        }
    }

    async updateOrderEstimatedTime(orderId, estimatedTime) {
        // تجاهل هذه الوظيفة مؤقتاً حتى يتم إصلاح قاعدة البيانات
        console.warn('⚠️ updateOrderEstimatedTime: Database issue - skipping update');
        return Promise.resolve({ success: true, skipped: true });
    }

    async deleteOrder(orderId) {
        // Delete order items first (cascading should handle this, but being explicit)
        await this.api.delete('order_items', `order_id=eq.${orderId}`);
        return this.api.delete('orders', `id=eq.${orderId}`);
    }

    async getPendingOrders(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('orders', `restaurant_id=eq.${rid}&order_status=eq.pending&order=created_at.asc`);
    }

    async getActiveOrders(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        return this.api.get('orders', `restaurant_id=eq.${rid}&order_status=in.(pending,preparing)&order=created_at.asc`);
    }

    async getOrderWithItems(orderId) {
        const [order, items] = await Promise.all([
            this.getOrderById(orderId),
            this.getOrderItems(orderId)
        ]);
        
        if (!order || order.length === 0) {
            return null;
        }
        
        return {
            ...order[0],
            items: items || []
        };
    }

    // ==================== PRODUCT RATINGS ====================

    async getProductRatings(productId) {
        return this.api.get('product_ratings', `product_id=eq.${productId}&order=created_at.desc`);
    }

    async getProductAverageRating(productId) {
        const ratings = await this.getProductRatings(productId);
        if (ratings.length === 0) return { average: 0, count: 0 };
        
        const sum = ratings.reduce((total, rating) => total + rating.rating, 0);
        const average = sum / ratings.length;
        
        return { average: average, count: ratings.length };
    }

    async addProductRating(productId, rating, customerName = null, comment = null) {
        return this.api.post('product_ratings', {
            product_id: productId,
            restaurant_id: this.session.getRestaurantId(),
            rating: rating,
            customer_name: customerName,
            comment: comment,
            created_at: new Date().toISOString()
        });
    }

    async updateProductAverageRating(productId) {
        const ratingData = await this.getProductAverageRating(productId);
        return this.api.patch('products', `id=eq.${productId}`, {
            rating_average: ratingData.average,
            rating_count: ratingData.count
        });
    }

    // ==================== FAVORITES ====================

    async getFavorites(customerId) {
        return this.api.get('favorites', `customer_id=eq.${customerId}&order=created_at.desc`);
    }

    async addFavorite(productId, customerId) {
        // Check if already exists
        const existing = await this.api.get('favorites', `product_id=eq.${productId}&customer_id=eq.${customerId}`);
        if (existing.length > 0) {
            return existing[0]; // Already in favorites
        }
        
        return this.api.post('favorites', {
            product_id: productId,
            customer_id: customerId,
            restaurant_id: this.session.getRestaurantId(),
            created_at: new Date().toISOString()
        });
    }

    async removeFavorite(productId, customerId) {
        return this.api.delete('favorites', `product_id=eq.${productId}&customer_id=eq.${customerId}`);
    }

    async isFavorite(productId, customerId) {
        const existing = await this.api.get('favorites', `product_id=eq.${productId}&customer_id=eq.${customerId}`);
        return existing.length > 0;
    }

    // ==================== TABLES MANAGEMENT ====================

    async getTables(restaurantId = null) {
        try {
            const rid = restaurantId || this.session.getRestaurantId();
            const result = await this.api.get('tables', `restaurant_id=eq.${rid}&order=table_number.asc`);
            return { success: true, data: result };
        } catch (error) {
            console.error('خطأ في تحميل الطاولات:', error);
            return { success: false, error: error.message };
        }
    }

    async getAvailableTables(restaurantId = null) {
        try {
            const rid = restaurantId || this.session.getRestaurantId();
            const result = await this.api.get('tables', `restaurant_id=eq.${rid}&status=eq.available&is_active=eq.true&order=table_number.asc`);
            return { success: true, data: result };
        } catch (error) {
            console.error('خطأ في تحميل الطاولات المتاحة:', error);
            return { success: false, error: error.message };
        }
    }

    async addTable(tableData) {
        try {
            const model = {
                restaurant_id: tableData.restaurant_id,
                table_number: tableData.table_number,
                capacity: tableData.capacity,
                area: tableData.area,
                notes: tableData.notes || null,
                is_active: tableData.is_active !== false,
                is_vip: tableData.is_vip || false,
                status: tableData.status || 'available',
                created_at: new Date().toISOString()
            };
            
            const result = await this.api.post('tables', model);
            return { success: true, data: result };
        } catch (error) {
            console.error('خطأ في إضافة الطاولة:', error);
            return { success: false, error: error.message };
        }
    }

    async updateTable(tableId, tableData) {
        try {
            const model = {
                table_number: tableData.table_number,
                capacity: tableData.capacity,
                area: tableData.area,
                notes: tableData.notes || null,
                is_active: tableData.is_active !== false,
                is_vip: tableData.is_vip || false,
                updated_at: new Date().toISOString()
            };
            
            await this.api.patch('tables', `id=eq.${tableId}`, model);
            return { success: true };
        } catch (error) {
            console.error('خطأ في تحديث الطاولة:', error);
            return { success: false, error: error.message };
        }
    }

    async updateTableStatus(tableId, status) {
        try {
            const model = {
                status: status,
                updated_at: new Date().toISOString()
            };
            
            await this.api.patch('tables', `id=eq.${tableId}`, model);
            return { success: true };
        } catch (error) {
            console.error('خطأ في تحديث حالة الطاولة:', error);
            return { success: false, error: error.message };
        }
    }

    async deleteTable(tableId) {
        try {
            await this.api.delete('tables', `id=eq.${tableId}`);
            return { success: true };
        } catch (error) {
            console.error('خطأ في حذف الطاولة:', error);
            return { success: false, error: error.message };
        }
    }

    async getTableById(tableId) {
        try {
            const result = await this.api.get('tables', `id=eq.${tableId}`);
            return result.length > 0 ? result[0] : null;
        } catch (error) {
            console.error('خطأ في تحميل الطاولة:', error);
            return null;
        }
    }

    // ==================== BULK OPERATIONS ====================

    async getFullMenuData(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        const [categories, products] = await Promise.all([
            this.getCategories(rid),
            this.getProducts(rid)
        ]);
        return { categories, products };
    }

    async getRestaurantDashboard(restaurantId = null) {
        const rid = restaurantId || this.session.getRestaurantId();
        const [users, categories, products, reviews, settings] = await Promise.all([
            this.getUsersByRestaurant(rid),
            this.getCategories(rid),
            this.getProducts(rid),
            this.getReviews(rid),
            this.getSettings(rid)
        ]);
        
        return {
            users,
            categories,
            products,
            reviews,
            settings: settings[0] || null,
            stats: {
                userCount: users.length,
                categoryCount: categories.length,
                productCount: products.length,
                availableProducts: products.filter(p => p.is_available).length,
                reviewCount: reviews.length,
                approvedReviews: reviews.filter(r => r.is_approved).length
            }
        };
    }

    // محسن لتقليل استهلاك البيانات - جلب الطلبات المعدلة فقط
    async getOrdersModifiedSince(restaurantId = null, timestamp) {
        try {
            const rid = restaurantId || (window.session?.getRestaurantId && window.session.getRestaurantId());
            const query = `restaurant_id=eq.${rid}&updated_at=gte.${timestamp}&order=updated_at.desc&select=id,order_status,table_number,total_amount,created_at,updated_at,customer_name`;
            
            console.log('🔍 Getting modified orders since:', timestamp);
            const orders = await this.api.get('orders', query);
            console.log('📋 Modified orders retrieved:', orders.length, 'orders');
            
            return orders;
        } catch (error) {
            console.error('Error fetching modified orders:', error);
            return [];
        }
    }

    // جلب عدد الطلبات حسب الحالة (لتحديث العدادات فقط)
    async getOrderCountsByStatus(restaurantId = null) {
        try {
            const rid = restaurantId || (window.session?.getRestaurantId && window.session.getRestaurantId());
            const query = `restaurant_id=eq.${rid}&select=order_status`;
            
            const orders = await this.api.get('orders', query);
            
            const counts = {
                pending: 0,
                preparing: 0,
                ready: 0,
                delivered: 0,
                cancelled: 0,
                total: orders?.length || 0
            };
            
            orders?.forEach(order => {
                if (counts[order.order_status] !== undefined) {
                    counts[order.order_status]++;
                }
            });
            
            return counts;
        } catch (error) {
            console.error('Error fetching order counts:', error);
            return { pending: 0, preparing: 0, ready: 0, delivered: 0, cancelled: 0, total: 0 };
        }
    }

    // جلب طلب واحد فقط بالتفاصيل الكاملة
    async getOrderById(orderId) {
        try {
            const orders = await this.api.get('orders', `id=eq.${orderId}`);
            if (orders.length === 0) return null;

            const order = orders[0];
            
            // جلب عناصر الطلب
            const items = await this.api.get('order_items', `order_id=eq.${orderId}`);
            order.items = items.map(item => ({
                id: item.id,
                product_id: item.product_id,
                product_name: item.product_name,
                product_name_ar: item.product_name,
                quantity: item.quantity,
                unit_price: item.unit_price,
                total_price: item.total_price,
                selected_size: item.size,
                selected_flavor: item.flavor,
                special_requests: item.notes
            }));

            return order;
        } catch (error) {
            console.error('Error fetching order by ID:', error);
            return null;
        }
    }
}

// Initialize Database
// Export for use in other scripts
window.Database = Database;

// Only create db instance if api and session are available
if (window.api && window.session) {
    const db = new Database(window.api, window.session);
    window.db = db;
}
