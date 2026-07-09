require('dotenv').config();
const { Telegraf, Markup, session } = require('telegraf');
const mongoose = require('mongoose');
const { Storage } = require('./storage');

const BOT_TOKEN = process.env.BOT_TOKEN;
const MAIN_ADMIN_ID = parseInt(process.env.ADMIN_ID);
const MONGO_URI = process.env.MONGO_URI;

mongoose.connect(MONGO_URI).then(() => {
    console.log("MongoDB-ga muvaffaqiyatli ulandi!");
}).catch(err => {
    console.error("MongoDB xatosi:", err);
});

const bot = new Telegraf(BOT_TOKEN);
const storage = new Storage();

bot.use(session());

const carts = new Map();
const tempData = new Map();

async function checkAdmin(userId) {
    if (userId === MAIN_ADMIN_ID) return true;
    const admins = await storage.getAdmins();
    return admins.includes(userId);
}

// ---------- MENYU ----------
const mainMenu = Markup.keyboard([
    ['🍔 Menu', '⭐ Mega Aksiyalar'],
    ['🛒 Savatcha', '📦 Buyurtmalarim'],
    ['📞 Biz bilan bog\'lanish', 'ℹ️ Bot haqida'],
    ['💡 Fikr va takliflar']
]).resize();

const adminMenu = Markup.keyboard([
    ['📦 Buyurtmalar', '📊 Statistika'],
    ['➕ Mahsulot qo\'shish', '➖ Mahsulot o\'chirish', '✏️ Mahsulot tahrirlash'],
    ['📂 Kategoriyalar', '💳 To\'lov sozlamalari'],
    ['⚙️ Guruh sozlamalari', '📢 Reklama yuborish'],
    ['👑 Admin boshqaruvi', '📥 Fikr va takliflar o\'qish'],
    ['📤 Asosiy menyu']
]).resize();

// ---------- /START ----------
bot.start(async (ctx) => {
    // Agar bot guruhga qo'shilgan bo'lsa, xabar bermasligi uchun
    if(ctx.chat.type !== 'private') return;

    const user = ctx.from;
    const isAdmin = await checkAdmin(user.id);
    
    await storage.addUser(user.id, user.username, user.first_name);
    
    let text = `🍽 *AdiFood botiga xush kelibsiz!*\n\n`;
    text += `👋 Salom ${user.first_name}!\n`;
    text += `📋 Menyudan taomlar va ichimliklarni tanlang.\n`;
    text += `⭐ Aksiyalar bo'limida chegirmali mahsulotlarni ko'ring.\n\n`;

    if (isAdmin) {
        text += `\n👨💼 *Siz admin paneliga kirdingiz!*`;
        await ctx.reply(text, { parse_mode: 'Markdown', ...adminMenu });
    } else {
        await ctx.reply(text, { parse_mode: 'Markdown', ...mainMenu });
    }
});

// ---------- MENU ----------
bot.hears('🍔 Menu', async (ctx) => {
    if(ctx.chat.type !== 'private') return;
    const categories = await storage.getCategories();
    if(categories.length === 0) {
        return ctx.reply("Hozircha menyu bo'sh.");
    }
    
    let text = `🍽 *Bizning menyu*\nKategoriyani tanlang:\n`;
    const buttons = categories.map(cat => [Markup.button.callback(cat, `cat_${cat}`)]);
    buttons.push([Markup.button.callback('🛒 Savatchaga o\'tish', 'view_cart')]);
    
    await ctx.reply(text, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
    });
});

bot.action(/cat_(.+)/, async (ctx) => {
    const category = ctx.match[1];
    const items = await storage.getProductsByCategory(category);
    
    let text = `📌 *${category}*\n\n`;
    if(items.length === 0) text += "Bu kategoriyada mahsulotlar yo'q.";
    
    const buttons = items.map(item => [
        Markup.button.callback(`${item.name} - ${item.price} so'm`, `add_${item.id}`)
    ]);
    buttons.push([Markup.button.callback('🔙 Orqaga', 'back_menu')]);
    
    await ctx.editMessageText(text, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
    });
});

bot.action(/add_(.+)/, async (ctx) => {
    const itemId = ctx.match[1];
    const item = await storage.getProduct(itemId);
    
    if (!item) {
        return ctx.answerCbQuery('❌ Mahsulot topilmadi!');
    }
    
    const userId = ctx.from.id;
    if (!carts.has(userId)) carts.set(userId, []);
    
    const cart = carts.get(userId);
    const existing = cart.find(i => i.id === itemId);
    
    if (existing) {
        existing.quantity = (existing.quantity || 1) + 1;
    } else {
        cart.push({ id: item.id, name: item.name, price: item.price, quantity: 1 });
    }
    
    await ctx.answerCbQuery(`✅ ${item.name} savatchaga qo'shildi!`);
    await ctx.reply(`🛒 ${item.name} savatchaga qo'shildi!\nJami: ${cart.length} ta xil mahsulot`);
});

// ---------- SAVATCHA ----------
bot.hears('🛒 Savatcha', async (ctx) => {
    if(ctx.chat.type !== 'private') return;
    const userId = ctx.from.id;
    const cart = carts.get(userId) || [];
    
    if (cart.length === 0) return ctx.reply('🛒 Savatchangiz bo\'sh. Menyudan taomlar tanlang!');
    
    let text = `🛒 *Savatchangiz*\n\n`;
    let total = 0;
    
    for (const item of cart) {
        const subtotal = item.price * item.quantity;
        text += `• ${item.name} x${item.quantity} = ${subtotal} so'm\n`;
        total += subtotal;
    }
    
    text += `\n💰 *Jami: ${total} so'm*`;
    
    const buttons = [
        [Markup.button.callback('📦 Buyurtma berish', 'checkout')],
        [Markup.button.callback('🗑 Savatchani tozalash', 'clear_cart')],
        [Markup.button.callback('🔙 Orqaga', 'back_menu')]
    ];
    
    await ctx.reply(text, { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) });
});

bot.action('clear_cart', async (ctx) => {
    carts.delete(ctx.from.id);
    await ctx.answerCbQuery('🗑 Savatcha tozalandi!');
    await ctx.editMessageText('🛒 Savatchangiz tozalandi!');
});

bot.action('checkout', async (ctx) => {
    const userId = ctx.from.id;
    const cart = carts.get(userId) || [];
    if (cart.length === 0) return ctx.answerCbQuery('❌ Savatcha bo\'sh!');
    
    tempData.set(`name_${userId}`, { cart });
    await ctx.reply('✍️ Iltimos, ismingiz va familiyangizni kiriting:');
});

bot.hears('ℹ️ Bot haqida', async (ctx) => {
    if(ctx.chat.type !== 'private') return;
    const text = `🤖 *AdiFood bot haqida*\n\n` +
                 `Bu bot orqali siz oson va tezkor taom buyurtma qilishingiz mumkin!\n\n` +
                 `👨‍💻 *Dasturchi:* [Turgunboyev Biloliddin](https://t.me/Dasturch1_bt)\n` +
                 `📌 Versiya: 3.2 (Multi-Admin)\n`;
    await ctx.reply(text, { parse_mode: 'Markdown', disable_web_page_preview: true });
});

bot.hears('⭐ Mega Aksiyalar', async (ctx) => {
    if(ctx.chat.type !== 'private') return;
    const discounts = await storage.getDiscounts();
    if (discounts.length === 0) {
        return ctx.reply('❌ Hozircha aksiyalar mavjud emas');
    }
    
    let text = `🔥 *Mega Aksiyalar!*\n\n`;
    const buttons = [];
    
    for (const item of discounts) {
        text += `🍽 *${item.name}*\n`;
        text += `💰 Asl narx: ${item.price} so'm\n`;
        const discountPrice = item.price - (item.price * item.discount / 100);
        text += `🔥 Chegirma: ${item.discount}%\n`;
        text += `💲 Aksiya narxi: ${discountPrice} so'm\n\n`;
        buttons.push([Markup.button.callback(`➕ ${item.name}`, `add_${item.id}`)]);
    }
    
    buttons.push([Markup.button.callback('🍔 Asosiy menyu', 'back_menu')]);
    await ctx.reply(text, { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) });
});

// ---------- RASM USHLOVCHI ----------
bot.on('photo', async (ctx, next) => {
    if(ctx.chat.type !== 'private') return next();
    const userId = ctx.from.id;
    const isAdmin = await checkAdmin(userId);
    
    // Mahsulot qo'shish uchun
    if (isAdmin && tempData.has(`add_product_${userId}`)) {
        const data = tempData.get(`add_product_${userId}`);
        if (data.step === 'image') {
            const photo = ctx.message.photo[ctx.message.photo.length - 1];
            data.image = photo.file_id;
            data.step = 'discount';
            await ctx.reply('🔥 Chegirma foizini kiriting (0 - aksiya yo\'q):');
            return;
        }
    }
    
    // Guruhga rasm bilan reklama yuborish
    if (isAdmin && tempData.has(`broadcast_${userId}`)) {
        const groupId = await storage.getGroupId();
        if (!groupId) {
            await ctx.reply("❌ Guruh ID si o'rnatilmagan! Avval '⚙️ Guruh sozlamalari' bo'limidan guruhni sozlang.");
            tempData.delete(`broadcast_${userId}`);
            return;
        }
        
        const photoId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
        const caption = ctx.message.caption || '';
        
        try {
            await bot.telegram.sendPhoto(groupId, photoId, { caption: caption, parse_mode: 'Markdown' });
            await ctx.reply("✅ Reklama guruhga muvaffaqiyatli yuborildi!");
        } catch (err) {
            await ctx.reply("❌ Xatolik yuz berdi. Bot guruhga qo'shilganiga va xabar yozish huquqi borligiga ishonch hosil qiling.\nXato: " + err.message);
        }
        tempData.delete(`broadcast_${userId}`);
        return;
    }
    
    return next();
});

// ---------- MATN USHLOVCHI ----------
bot.on('text', async (ctx, next) => {
    if(ctx.chat.type !== 'private') return next();
    
    const userId = ctx.from.id;
    const text = ctx.message.text;
    const isAdmin = await checkAdmin(userId);
    
    // Mijoz buyurtma rasmiylashtirishi
    if (tempData.has(`name_${userId}`)) {
        const data = tempData.get(`name_${userId}`);
        if (!data.phone) {
            data.name = text;
            data.phone = true;
            tempData.set(`name_${userId}`, data);
            await ctx.reply('📱 Telefon raqamingizni kiriting:');
            return;
        }
    }
    
    if (tempData.has(`phone_${userId}`)) {
        const data = tempData.get(`phone_${userId}`);
        if (!data.address) {
            data.phone = text;
            data.address = true;
            tempData.set(`phone_${userId}`, data);
            await ctx.reply('📍 Yetkazib berish manzilini kiriting (yoki lokatsiya yuboring):');
            return;
        }
    }
    
    if (tempData.has(`address_${userId}`)) {
        const data = tempData.get(`address_${userId}`);
        data.address = text;
        const totalAmount = data.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
        
        const order = {
            id: Date.now(),
            userId: userId,
            items: data.cart,
            total: totalAmount,
            name: data.name,
            phone: data.phone,
            address: data.address,
            status: 'pending',
            paymentStatus: 'pending'
        };
        
        await storage.saveOrder(order);
        carts.delete(userId);
        tempData.delete(`address_${userId}`);
        tempData.delete(`phone_${userId}`);
        tempData.delete(`name_${userId}`);
        
        const pSettings = await storage.getPaymentSettings();
        
        let text2 = `✅ *Buyurtma qabul qilindi!*\n\n`;
        text2 += `📋 Buyurtma raqami: #${order.id}\n👤 Mijoz: ${order.name}\n📱 Telefon: ${order.phone}\n📍 Manzil: ${order.address}\n💰 Jami: ${order.total} so'm\n\n`;
        
        if (pSettings.cardNumber) {
            text2 += `💳 *To'lov uchun karta:*\n\`${pSettings.cardNumber}\` (${pSettings.cardHolder})\n\n_Iltimos, to'lov qilib chekni kuting, yoki tayyor bo'lganda naqd to'laysiz._\n`;
        }
        
        text2 += `⏳ Admin tasdiqlashini kuting.`;
        await ctx.reply(text2, { parse_mode: 'Markdown' });
        
        const adminText = `🔔 *Yangi buyurtma!* #${order.id}\n👤 ${order.name}\n📱 ${order.phone}\n📍 ${order.address}\n💰 ${order.total} so'm`;
        try {
            await bot.telegram.sendMessage(MAIN_ADMIN_ID, adminText, { parse_mode: 'Markdown' });
        } catch (e) {}
        return;
    }

    // Fikr va takliflar
    if (text === '💡 Fikr va takliflar') {
        tempData.set(`feedback_${userId}`, true);
        await ctx.reply("✍️ Fikr va takliflaringizni yozib yuboring:");
        return;
    }
    
    if (tempData.has(`feedback_${userId}`)) {
        await storage.saveFeedback(userId, text);
        tempData.delete(`feedback_${userId}`);
        await ctx.reply("✅ Fikringiz adminga yuborildi. Rahmat!");
        try {
            await bot.telegram.sendMessage(MAIN_ADMIN_ID, `💡 *Yangi fikr/taklif* (ID: ${userId}):\n\n${text}`, { parse_mode: 'Markdown' });
        } catch(e) {}
        return;
    }
    
    // ================= ADMIN QISMI =================
    if (isAdmin) {
        
        if (text === '📤 Asosiy menyu') {
            await ctx.reply('Asosiy menyuga qaytdingiz.', mainMenu);
            return;
        }

        // Admin: Kategoriyalar
        if (text === '📂 Kategoriyalar') {
            const cats = await storage.getCategories();
            let msg = `📂 *Kategoriyalar:*\n` + cats.map(c => `• ${c}`).join('\n') + `\n\n_Kategoriya qo'shish uchun /addcat Nom, o'chirish uchun /delcat Nom deb yozing_`;
            await ctx.reply(msg, { parse_mode: 'Markdown' });
            return;
        }
        
        if (text.startsWith('/addcat ')) {
            const catName = text.split('/addcat ')[1];
            await storage.addCategory(catName);
            await ctx.reply(`✅ ${catName} kategoriyasi qo'shildi.`);
            return;
        }
        if (text.startsWith('/delcat ')) {
            const catName = text.split('/delcat ')[1];
            await storage.deleteCategory(catName);
            await ctx.reply(`🗑 ${catName} kategoriyasi o'chirildi.`);
            return;
        }
        
        // Admin: Guruh Sozlamalari
        if (text === '⚙️ Guruh sozlamalari') {
            const gId = await storage.getGroupId();
            let msg = `⚙️ *Guruh sozlamalari*\n\nJoriy guruh ID si: \`${gId || "O'rnatilmagan"}\`\n\nYangi guruh ID sini o'rnatish uchun uni yuboring. (Masalan: -100123456789)\n_Yoki botni guruhga qo'shib, guruhda /setgroup buyrug'ini yozing._`;
            tempData.set(`set_group_${userId}`, true);
            await ctx.reply(msg, { parse_mode: 'Markdown' });
            return;
        }
        if (tempData.has(`set_group_${userId}`)) {
            await storage.saveGroupId(text);
            tempData.delete(`set_group_${userId}`);
            await ctx.reply(`✅ Guruh ID si saqlandi: ${text}`);
            return;
        }
        
        // Admin: Reklama yuborish
        if (text === '📢 Reklama yuborish') {
            tempData.set(`broadcast_${userId}`, true);
            await ctx.reply("📢 Guruhga yuboriladigan rasm va matnni (yoki faqat matnni) yuboring:");
            return;
        }
        if (tempData.has(`broadcast_${userId}`)) {
            const groupId = await storage.getGroupId();
            if (!groupId) {
                await ctx.reply("❌ Guruh ID si o'rnatilmagan! Avval '⚙️ Guruh sozlamalari' bo'limidan guruhni sozlang.");
                tempData.delete(`broadcast_${userId}`);
                return;
            }
            
            try {
                await bot.telegram.sendMessage(groupId, text, { parse_mode: 'Markdown' });
                await ctx.reply("✅ Reklama guruhga muvaffaqiyatli yuborildi!");
            } catch (err) {
                await ctx.reply("❌ Xatolik yuz berdi. Bot guruhga qo'shilganiga va xabar yozish huquqi borligiga ishonch hosil qiling.\nXato: " + err.message);
            }
            tempData.delete(`broadcast_${userId}`);
            return;
        }

        // Admin: Boshqaruvi
        if (text === '👑 Admin boshqaruvi') {
            const admins = await storage.getAdmins();
            let msg = `👑 *Admin boshqaruvi*\n\nAsosiy admin: \`${MAIN_ADMIN_ID}\`\n\n*Boshqa adminlar:*\n`;
            if (admins.length === 0) msg += "Hozircha qo'shimcha adminlar yo'q.\n";
            else admins.forEach(a => msg += `• \`${a}\`\n`);
            
            msg += `\n_Yangi admin qo'shish uchun: /addadmin ID_\n_Adminni o'chirish uchun: /deladmin ID_`;
            await ctx.reply(msg, { parse_mode: 'Markdown' });
            return;
        }
        if (text.startsWith('/addadmin ')) {
            const idToAd = parseInt(text.split(' ')[1]);
            if (isNaN(idToAd)) return ctx.reply("ID raqam bo'lishi kerak.");
            await storage.addAdmin(idToAd);
            await ctx.reply(`✅ ID ${idToAd} adminga aylantirildi!`);
            return;
        }
        if (text.startsWith('/deladmin ')) {
            const idToDel = parseInt(text.split(' ')[1]);
            await storage.removeAdmin(idToDel);
            await ctx.reply(`🗑 ID ${idToDel} adminlikdan o'chirildi!`);
            return;
        }
        
        // Admin: To'lov sozlamalari 
        if (tempData.has(`change_card_${userId}`)) {
            await storage.savePaymentSettings({ cardNumber: text });
            tempData.delete(`change_card_${userId}`);
            await ctx.reply(`✅ Karta raqami saqlandi!`);
            return;
        }
        if (tempData.has(`change_holder_${userId}`)) {
            await storage.savePaymentSettings({ cardHolder: text });
            tempData.delete(`change_holder_${userId}`);
            await ctx.reply(`✅ Karta egasi saqlandi!`);
            return;
        }
        
        // Admin: Mahsulot tahrirlash
        if (text === '✏️ Mahsulot tahrirlash') {
            const products = await storage.getProducts();
            if (products.length === 0) return ctx.reply("❌ Mahsulotlar yo'q.");
            let msg = `✏️ *Tahrirlash uchun mahsulot ID sini yozing (masalan: /edit item_123)*\n\n`;
            products.forEach(p => msg += `• ${p.name} - \`/edit ${p.id}\`\n`);
            await ctx.reply(msg, { parse_mode: 'Markdown' });
            return;
        }
        if (text.startsWith('/edit ')) {
            const pId = text.split(' ')[1];
            const prod = await storage.getProduct(pId);
            if (!prod) return ctx.reply("❌ Mahsulot topilmadi.");
            tempData.set(`edit_prod_${userId}`, { id: prod.id, step: 'field' });
            
            const buttons = Markup.inlineKeyboard([
                [Markup.button.callback("Nomi", "editfield_name"), Markup.button.callback("Narxi", "editfield_price")],
                [Markup.button.callback("Kategoriya", "editfield_category"), Markup.button.callback("Chegirma", "editfield_discount")]
            ]);
            await ctx.reply(`Tahrirlanmoqda: ${prod.name}\nQaysi maydonni o'zgartiramiz?`, buttons);
            return;
        }
        
        if (tempData.has(`edit_prod_${userId}`)) {
            const data = tempData.get(`edit_prod_${userId}`);
            if (data.step === 'value') {
                const update = {};
                if (data.field === 'price' || data.field === 'discount') update[data.field] = Number(text);
                else update[data.field] = text;
                
                await storage.updateProduct(data.id, update);
                tempData.delete(`edit_prod_${userId}`);
                await ctx.reply("✅ Mahsulot yangilandi!");
                return;
            }
        }
        
        // Admin: Mahsulot qo'shish
        if (text === '➕ Mahsulot qo\'shish') {
            tempData.set(`add_product_${userId}`, { step: 'name' });
            await ctx.reply('✍️ Yangi mahsulot nomini kiriting:');
            return;
        }
        
        if (tempData.has(`add_product_${userId}`)) {
            const data = tempData.get(`add_product_${userId}`);
            if (data.step === 'name') {
                data.name = text; data.step = 'price';
                await ctx.reply('💰 Mahsulot narxini kiriting:'); return;
            } else if (data.step === 'price') {
                data.price = parseInt(text); data.step = 'category';
                await ctx.reply('📌 Kategoriyasini kiriting:'); return;
            } else if (data.step === 'category') {
                data.category = text; data.step = 'image';
                await ctx.reply('🖼 Rasm yuboring (yoki "skip"):'); return;
            } else if (data.step === 'image') {
                data.image = null; data.step = 'discount';
                await ctx.reply('🔥 Chegirma foizi:'); return;
            } else if (data.step === 'discount') {
                data.discount = parseInt(text) || 0;
                
                const newItem = {
                    id: `item_${Date.now()}`,
                    name: data.name, price: data.price, category: data.category,
                    image: data.image, discount: data.discount
                };
                await storage.addProduct(newItem);
                tempData.delete(`add_product_${userId}`);
                await ctx.reply(`✅ Qo'shildi: ${data.name}`);
                return;
            }
        }
        
        // Admin: Mahsulot o'chirish
        if (text === '➖ Mahsulot o\'chirish') {
            const items = await storage.getProducts();
            let txt = `🗑 *Mahsulot o'chirish*\n\n`;
            for (const item of items) {
                txt += `📌 ${item.name} - ${item.price} so'm\nID: \`${item.id}\`\n\n`;
            }
            await ctx.reply(txt, { parse_mode: 'Markdown' });
            await ctx.reply('✍️ O\'chirmoqchi bo\'lgan mahsulot ID sini kiriting:');
            return;
        }
        if (text.startsWith('item_')) {
            const success = await storage.deleteProduct(text);
            if (success) await ctx.reply(`✅ O'chirildi!`);
            else await ctx.reply(`❌ Topilmadi!`);
            return;
        }
    }

    return next();
});

// Guruhda admin /setgroup deb yozsa
bot.command('setgroup', async (ctx) => {
    const isAdmin = await checkAdmin(ctx.from.id);
    if (!isAdmin) return;
    if (ctx.chat.type === 'private') {
        return ctx.reply("Bu buyruqni guruh ichida yozishingiz kerak.");
    }
    
    await storage.saveGroupId(ctx.chat.id.toString());
    await ctx.reply(`✅ Bu guruh ID si muvaffaqiyatli sozlandi!\nID: ${ctx.chat.id}\nEndi botdan "Reklama yuborish" orqali shu guruhga xabarlar yuborishingiz mumkin.`);
});


// Admin callbacklari (Mahsulot tahrirlash uchun)
bot.action(/editfield_(.+)/, async (ctx) => {
    const userId = ctx.from.id;
    const isAdmin = await checkAdmin(userId);
    if (!isAdmin) return;
    
    const field = ctx.match[1];
    const data = tempData.get(`edit_prod_${userId}`);
    if (data) {
        data.step = 'value';
        data.field = field;
        await ctx.reply(`Yangi ${field} qiymatini kiriting:`);
    }
});

// Lokatsiya ushlash (o'zgarishsiz)
bot.on('location', async (ctx) => {
    if(ctx.chat.type !== 'private') return;
    const userId = ctx.from.id;
    const location = ctx.message.location;
    if (tempData.has(`address_${userId}`)) {
        const data = tempData.get(`address_${userId}`);
        data.address = `📍 Lat: ${location.latitude}, Lon: ${location.longitude}`;
        
        const totalAmount = data.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const order = {
            id: Date.now(),
            userId: userId, items: data.cart, total: totalAmount,
            name: data.name, phone: data.phone, address: data.address
        };
        await storage.saveOrder(order);
        carts.delete(userId);
        
        tempData.delete(`address_${userId}`);
        tempData.delete(`phone_${userId}`);
        tempData.delete(`name_${userId}`);
        
        await ctx.reply(`✅ Buyurtma qabul qilindi!\n\nJami: ${order.total} so'm.\nAdmin tasdiqlashini kuting.`);
        try {
            await bot.telegram.sendMessage(MAIN_ADMIN_ID, `🔔 Yangi buyurtma!\n#${order.id}\nManzil lokatsiya tashlandi.`);
        } catch(e) {}
    }
});

bot.action('view_cart', async (ctx) => {
    bot.handleUpdate({ message: { text: '🛒 Savatcha', from: ctx.from, chat: ctx.chat } });
});
bot.action('back_menu', async (ctx) => {
    await ctx.editMessageText('🏠 Asosiy menyu');
});

// Xatoliklarni ushlash (Crash bo'lmasligi uchun)
bot.catch((err, ctx) => {
    console.error(`Bot xatosi ${ctx.updateType}:`, err);
});

// Server boshlash
if (require.main === module) {
    bot.launch().then(() => console.log('Bot is running...'));
}
module.exports = bot;
