const { User, Category, Product, Order, Settings, Feedback } = require('./models');

class Storage {
    // ---- USERS ----
    async addUser(id, username, firstName) {
        let user = await User.findOne({ id });
        if (!user) {
            user = new User({ id, username, firstName });
            await user.save();
        }
        return user;
    }

    // ---- ORDERS ----
    async saveOrder(orderData) {
        const order = new Order(orderData);
        await order.save();
        return order;
    }

    async getOrders() {
        return await Order.find().sort({ createdAt: -1 });
    }

    async getOrder(orderId) {
        return await Order.findOne({ id: orderId });
    }

    async updateOrderStatus(orderId, status) {
        return await Order.findOneAndUpdate({ id: orderId }, { status });
    }

    async updateOrderPayment(orderId, status) {
        return await Order.findOneAndUpdate({ id: orderId }, { paymentStatus: status });
    }

    // ---- CATEGORIES ----
    async getCategories() {
        const categories = await Category.find();
        return categories.map(c => c.name);
    }

    async addCategory(name) {
        const existing = await Category.findOne({ name });
        if (!existing) {
            await new Category({ name }).save();
            return true;
        }
        return false;
    }

    async deleteCategory(name) {
        await Category.deleteOne({ name });
    }

    // ---- PRODUCTS ----
    async getProducts() {
        return await Product.find();
    }

    async getProductsByCategory(category) {
        return await Product.find({ category });
    }

    async getProduct(id) {
        return await Product.findOne({ id });
    }

    async getDiscounts() {
        return await Product.find({ discount: { $gt: 0 } });
    }

    async addProduct(item) {
        const product = new Product(item);
        await product.save();
    }

    async deleteProduct(id) {
        const res = await Product.deleteOne({ id });
        return res.deletedCount > 0;
    }

    async updateProduct(id, updateData) {
        return await Product.findOneAndUpdate({ id }, updateData);
    }

    // ---- SETTINGS ----
    async getPaymentSettings() {
        const cardNum = await Settings.findOne({ key: 'cardNumber' });
        const cardHold = await Settings.findOne({ key: 'cardHolder' });
        
        return {
            cardNumber: cardNum ? cardNum.value : '',
            cardHolder: cardHold ? cardHold.value : ''
        };
    }

    async savePaymentSettings(settings) {
        if (settings.cardNumber !== undefined) {
            await Settings.findOneAndUpdate(
                { key: 'cardNumber' },
                { value: settings.cardNumber },
                { upsert: true }
            );
        }
        if (settings.cardHolder !== undefined) {
            await Settings.findOneAndUpdate(
                { key: 'cardHolder' },
                { value: settings.cardHolder },
                { upsert: true }
            );
        }
    }

    // ---- ADMIN SETTINGS ----
    async getAdmins() {
        const setting = await Settings.findOne({ key: 'admins' });
        return setting ? setting.value : [];
    }

    async addAdmin(adminId) {
        let setting = await Settings.findOne({ key: 'admins' });
        if (!setting) {
            setting = new Settings({ key: 'admins', value: [] });
        }
        if (!setting.value.includes(adminId)) {
            setting.value.push(adminId);
            setting.markModified('value');
            await setting.save();
        }
    }

    async removeAdmin(adminId) {
        let setting = await Settings.findOne({ key: 'admins' });
        if (setting && setting.value.includes(adminId)) {
            setting.value = setting.value.filter(id => id !== adminId);
            setting.markModified('value');
            await setting.save();
        }
    }

    // ---- GROUP SETTINGS ----
    async getGroupId() {
        const setting = await Settings.findOne({ key: 'groupId' });
        return setting ? setting.value : null;
    }

    async saveGroupId(groupId) {
        await Settings.findOneAndUpdate(
            { key: 'groupId' },
            { value: groupId },
            { upsert: true }
        );
    }

    // ---- FEEDBACK ----
    async saveFeedback(userId, text) {
        const fb = new Feedback({ userId, text });
        await fb.save();
    }
    
    async getFeedbacks() {
        return await Feedback.find().sort({ createdAt: -1 });
    }
}

module.exports = { Storage };
