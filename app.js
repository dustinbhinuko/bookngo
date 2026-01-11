const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');

const db = mysql.createConnection({
    host: 'localhost', user: 'root', password: 'password', database: 'bookngo'
});

db.connect(err => { if (err) throw err; console.log('Database Terkoneksi!'); });

const storage = multer.diskStorage({
    destination: './uploads',
    filename: (req, file, cb) => { cb(null, Date.now() + '_' + file.originalname); }
});
const upload = multer({ storage: storage });

/* --- ROUTES --- */

app.post('/login', (req, res) => {
    const { username, password } = req.body;
    db.query('SELECT * FROM users WHERE username = ? AND password = ?', [username, password], (err, result) => {
        if (err) return res.status(500).json(err);
        if (result.length > 0) res.json({ status: 'success', data: result[0] });
        else res.status(401).json({ status: 'error', message: 'Salah password/username' });
    });
});

app.post('/register', (req, res) => {
    const { username, password, address } = req.body;
    db.query('INSERT INTO users (username, password, role, address) VALUES (?, ?, ?, ?)', 
    [username, password, 'user', address], (err, result) => {
        if (err) return res.status(500).json(err);
        res.json({ message: 'Registrasi berhasil', id: result.insertId });
    });
});

app.get('/books', (req, res) => {
    db.query('SELECT * FROM books', (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result);
    });
});

// ADD BOOK (Simple)
app.post('/books/simple', (req, res) => {
    const { title, author, stock, price_per_day, image_path } = req.body;
    db.query('INSERT INTO books (title, author, stock, price_per_day, image_path) VALUES (?, ?, ?, ?, ?)', 
    [title, author, stock, price_per_day, image_path], (err, result) => {
        if (err) return res.status(500).json(err);
        res.json({ message: 'Buku ditambahkan', id: result.insertId });
    });
});
app.put('/books/:id', (req, res) => {
    const bookId = req.params.id;
    const { title, author, stock, price_per_day, image_path } = req.body;
    
    const sql = 'UPDATE books SET title = ?, author = ?, stock = ?, price_per_day = ?, image_path = ? WHERE id = ?';
    db.query(sql, [title, author, stock, price_per_day, image_path, bookId], (err, result) => {
        if (err) return res.status(500).json(err);
        res.json({ message: 'Data buku berhasil diupdate' });
    });
});

app.delete('/books/:id', (req, res) => {
    db.query('DELETE FROM books WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json(err);
        res.json({ message: 'Buku dihapus' });
    });
});

// TRANSAKSI (Kurangi Stok)
app.post('/transactions', (req, res) => {
    const { user_id, book_id, duration_days, total_price } = req.body;
    const borrow_date = new Date();
    
    db.query('SELECT stock FROM books WHERE id = ?', [book_id], (err, results) => {
        if (err) return res.status(500).json(err);
        if (results.length === 0 || results[0].stock <= 0) return res.status(400).json({ message: 'Stok habis!' });

        db.query('UPDATE books SET stock = stock - 1 WHERE id = ?', [book_id], (err) => {
            if (err) return res.status(500).json(err);
            db.query('INSERT INTO transactions (user_id, book_id, borrow_date, duration_days, total_price, status) VALUES (?, ?, ?, ?, ?, "PENDING")', 
            [user_id, book_id, borrow_date, duration_days, total_price], (err, result) => {
                if (err) return res.status(500).json(err);
                res.json({ message: 'Peminjaman berhasil', id: result.insertId });
            });
        });
    });
});

app.get('/transactions/:user_id', (req, res) => {
    db.query('SELECT t.*, b.title, b.image_path FROM transactions t JOIN books b ON t.book_id = b.id WHERE t.user_id = ? ORDER BY t.id DESC', 
    [req.params.user_id], (err, resDb) => {
        if (err) return res.status(500).json(err);
        res.json(resDb);
    });
});

app.get('/admin/transactions', (req, res) => {
    db.query('SELECT t.*, u.username, u.address, b.title, b.image_path FROM transactions t JOIN users u ON t.user_id = u.id JOIN books b ON t.book_id = b.id ORDER BY t.id DESC', 
    (err, resDb) => {
        if (err) return res.status(500).json(err);
        res.json(resDb);
    });
});

// UPDATE STATUS (Tambah Stok jika RETURNED)
app.put('/transactions/:id/status', (req, res) => {
    const { status } = req.body;
    const transactionId = req.params.id;
    
    db.query('UPDATE transactions SET status = ? WHERE id = ?', [status, transactionId], (err) => {
        if (err) return res.status(500).json(err);
        
        if (status === 'RETURNED') {
            db.query('SELECT book_id FROM transactions WHERE id = ?', [transactionId], (err, rows) => {
                if (!err && rows.length > 0) {
                    db.query('UPDATE books SET stock = stock + 1 WHERE id = ?', [rows[0].book_id]);
                }
            });
        }
        res.json({ message: 'Status berhasil diupdate' });
    });
});

app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));