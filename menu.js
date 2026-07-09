class Menu {
    constructor() {
        this.items = [
            { id: 'item_1', name: 'Cheeseburger', price: 25000, category: 'Burger', discount: 0 },
            { id: 'item_2', name: 'Lavash', price: 22000, category: 'Lavash', discount: 10 },
            { id: 'item_3', name: 'Cola 1L', price: 10000, category: 'Ichimliklar', discount: 0 }
        ];
    }

    getCategories() {
        const categories = new Set(this.items.map(i => i.category));
        return Array.from(categories);
    }

    getItemsByCategory(category) {
        return this.items.filter(i => i.category === category);
    }

    getItem(id) {
        return this.items.find(i => i.id === id);
    }

    getItems() {
        return this.items;
    }

    getDiscounts() {
        return this.items.filter(i => i.discount > 0);
    }

    addItem(item) {
        this.items.push(item);
    }

    removeItem(id) {
        const index = this.items.findIndex(i => i.id === id);
        if (index !== -1) {
            this.items.splice(index, 1);
            return true;
        }
        return false;
    }
}

module.exports = new Menu();
