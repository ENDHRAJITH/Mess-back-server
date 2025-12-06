const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const PORT = 5000;

app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'mess_management'
});

db.connect((err) => {
  if (err) {
    console.error('❌ Database connection failed:', err);
    return;
  }
  console.log('✅ MySQL Database Connected');
});

// ============================================
// AUTHENTICATION
// ============================================

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const query = 'SELECT * FROM users WHERE username = ? AND password = ?';
  
  db.query(query, [username, password], (err, results) => {
    if (err) {
      console.error('Login error:', err);
      return res.status(500).json({ error: 'Database error' });
    }

    if (results.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = results[0];

    if (user.role === 'student') {
      const studentQuery = 'SELECT * FROM students WHERE user_id = ? AND status = "active"';
      db.query(studentQuery, [user.user_id], (err, studentResults) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        
        if (studentResults.length === 0) {
          return res.status(401).json({ error: 'Student account not found or inactive' });
        }
        
        return res.json({
          success: true,
          user: {
            user_id: user.user_id,
            username: user.username,
            role: user.role,
            ...studentResults[0]
          }
        });
      });
    } else {
      return res.json({
        success: true,
        user: {
          user_id: user.user_id,
          username: user.username,
          role: user.role
        }
      });
    }
  });
});

// Student Registration
app.post('/api/register', (req, res) => {
  const { username, password, name, department, year, room_no, email, phone } = req.body;

  if (!username || !password || !name || !department || !year || !room_no) {
    return res.status(400).json({ error: 'All required fields must be provided' });
  }

  // Check if username already exists
  const checkQuery = 'SELECT * FROM users WHERE username = ?';
  db.query(checkQuery, [username], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (results.length > 0) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    // Insert user
    const userQuery = 'INSERT INTO users (username, password, role) VALUES (?, ?, "student")';
    db.query(userQuery, [username, password], (err, userResult) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to create user' });
      }

      const userId = userResult.insertId;

      // Insert student
      const studentQuery = `
        INSERT INTO students (user_id, name, department, year, room_no, email, phone, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
      `;
      
      db.query(studentQuery, [userId, name, department, year, room_no, email, phone], (err, studentResult) => {
        if (err) {
          // Rollback user creation
          db.query('DELETE FROM users WHERE user_id = ?', [userId]);
          return res.status(500).json({ error: 'Failed to create student profile' });
        }

        res.json({
          success: true,
          message: 'Registration successful! You can now login.',
          student_id: studentResult.insertId
        });
      });
    });
  });
});

// ============================================
// STUDENT MANAGEMENT (Admin)
// ============================================

// Get all students with search and filter
app.get('/api/students', (req, res) => {
  const { search, department, year, status } = req.query;
  
  let query = `
    SELECT s.*, u.username 
    FROM students s 
    JOIN users u ON s.user_id = u.user_id 
    WHERE 1=1
  `;
  const params = [];

  if (search) {
    query += ` AND (s.name LIKE ? OR s.student_id LIKE ? OR s.room_no LIKE ?)`;
    const searchTerm = `%${search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  if (department) {
    query += ` AND s.department = ?`;
    params.push(department);
  }

  if (year) {
    query += ` AND s.year = ?`;
    params.push(year);
  }

  if (status) {
    query += ` AND s.status = ?`;
    params.push(status);
  }

  query += ` ORDER BY s.name`;
  
  db.query(query, params, (err, results) => {
    if (err) {
      console.error('Get students error:', err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// Add new student (Admin)
app.post('/api/admin/students', (req, res) => {
  const { username, password, name, department, year, room_no, email, phone } = req.body;

  if (!username || !password || !name || !department || !year || !room_no) {
    return res.status(400).json({ error: 'All required fields must be provided' });
  }

  // Check if username exists
  const checkQuery = 'SELECT * FROM users WHERE username = ?';
  db.query(checkQuery, [username], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (results.length > 0) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    // Insert user
    const userQuery = 'INSERT INTO users (username, password, role) VALUES (?, ?, "student")';
    db.query(userQuery, [username, password], (err, userResult) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to create user' });
      }

      const userId = userResult.insertId;

      // Insert student
      const studentQuery = `
        INSERT INTO students (user_id, name, department, year, room_no, email, phone, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
      `;
      
      db.query(studentQuery, [userId, name, department, year, room_no, email, phone], (err) => {
        if (err) {
          db.query('DELETE FROM users WHERE user_id = ?', [userId]);
          return res.status(500).json({ error: 'Failed to create student profile' });
        }

        res.json({ success: true, message: 'Student added successfully' });
      });
    });
  });
});

// Update student
app.put('/api/admin/students/:student_id', (req, res) => {
  const { student_id } = req.params;
  const { name, department, year, room_no, email, phone, status } = req.body;

  const query = `
    UPDATE students 
    SET name = ?, department = ?, year = ?, room_no = ?, email = ?, phone = ?, status = ?
    WHERE student_id = ?
  `;

  db.query(query, [name, department, year, room_no, email, phone, status, student_id], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to update student' });
    }
    res.json({ success: true, message: 'Student updated successfully' });
  });
});

// Delete student (soft delete - set status to inactive)
app.delete('/api/admin/students/:student_id', (req, res) => {
  const { student_id } = req.params;

  // Check for unpaid bills
  const checkQuery = `
    SELECT COUNT(*) as unpaid_count 
    FROM monthly_bill 
    WHERE student_id = ? AND payment_status = 'pending'
  `;

  db.query(checkQuery, [student_id], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (results[0].unpaid_count > 0) {
      return res.status(400).json({ 
        error: 'Cannot delete student with unpaid bills',
        unpaid_count: results[0].unpaid_count
      });
    }

    // Soft delete - set status to inactive
    const updateQuery = 'UPDATE students SET status = "inactive" WHERE student_id = ?';
    db.query(updateQuery, [student_id], (err) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to delete student' });
      }
      res.json({ success: true, message: 'Student deleted successfully' });
    });
  });
});

// ============================================
// ATTENDANCE
// ============================================

app.get('/api/attendance/:date', (req, res) => {
  const { date } = req.params;
  
  const query = `
    SELECT a.*, s.name, s.department, s.room_no
    FROM attendance a
    JOIN students s ON a.student_id = s.student_id
    WHERE a.date = ? AND s.status = 'active'
    ORDER BY s.name
  `;
  
  db.query(query, [date], (err, results) => {
    if (err) {
      console.error('Get attendance error:', err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

app.post('/api/attendance/bulk-update', (req, res) => {
  const { date, meal_type, updates } = req.body;

  if (!date || !meal_type || !updates || updates.length === 0) {
    return res.status(400).json({ error: 'Invalid data' });
  }

  let completed = 0;
  const total = updates.length;
  const errors = [];

  updates.forEach(update => {
    const { student_id, status } = update;
    
    const checkQuery = 'SELECT * FROM attendance WHERE student_id = ? AND date = ?';
    
    db.query(checkQuery, [student_id, date], (err, results) => {
      if (err) {
        errors.push({ student_id, error: err.message });
        completed++;
        if (completed === total) {
          return res.json({ success: true, errors });
        }
        return;
      }

      if (results.length === 0) {
        const insertQuery = `
          INSERT INTO attendance (student_id, date, ${meal_type})
          VALUES (?, ?, ?)
        `;
        
        db.query(insertQuery, [student_id, date, status], (err) => {
          if (err) {
            errors.push({ student_id, error: err.message });
          }
          completed++;
          if (completed === total) {
            return res.json({ success: true, errors });
          }
        });
      } else {
        const updateQuery = `
          UPDATE attendance 
          SET ${meal_type} = ?
          WHERE student_id = ? AND date = ?
        `;
        
        db.query(updateQuery, [status, student_id, date], (err) => {
          if (err) {
            errors.push({ student_id, error: err.message });
          }
          completed++;
          if (completed === total) {
            return res.json({ success: true, errors });
          }
        });
      }
    });
  });
});

// ============================================
// STUDENT VIEWS
// ============================================

app.get('/api/student/:student_id/attendance', (req, res) => {
  const { student_id } = req.params;
  const { month, year } = req.query;

  let query = `SELECT * FROM attendance WHERE student_id = ?`;
  const params = [student_id];

  if (month && year) {
    query += ' AND MONTH(date) = ? AND YEAR(date) = ?';
    params.push(month, year);
  }

  query += ' ORDER BY date DESC';

  db.query(query, params, (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

app.get('/api/student/:student_id/bill', (req, res) => {
  const { student_id } = req.params;
  const { month, year } = req.query;

  if (!month || !year) {
    return res.status(400).json({ error: 'Month and year required' });
  }

  const query = `
    SELECT * FROM attendance 
    WHERE student_id = ? AND MONTH(date) = ? AND YEAR(date) = ?
  `;

  db.query(query, [student_id, month, year], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    const totalDaysInMonth = new Date(year, month, 0).getDate();
    const leaveDays = results.filter(r => r.day_status === 'leave').length;
    const presentDays = results.filter(r => r.day_status === 'present').length;
    const amountPerDay = 108;
    let totalAmount = totalDaysInMonth * amountPerDay;

    if (leaveDays >= 5) {
      totalAmount = totalAmount - (leaveDays * amountPerDay);
    }

    res.json({
      month,
      year,
      total_days: totalDaysInMonth,
      leave_days: leaveDays,
      present_days: presentDays,
      amount_per_day: amountPerDay,
      total_amount: totalAmount,
      attendance: results
    });
  });
});

app.get('/api/student/:student_id/bill-history', (req, res) => {
  const { student_id } = req.params;

  const query = `
    SELECT * FROM monthly_bill 
    WHERE student_id = ?
    ORDER BY year DESC, month DESC
  `;

  db.query(query, [student_id], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// ============================================
// PAYMENT
// ============================================

// Generate payment QR code data
app.post('/api/payment/generate-qr', (req, res) => {
  const { student_id, bill_id, amount } = req.body;

  if (!student_id || !bill_id || !amount) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Get student details
  const query = 'SELECT * FROM students WHERE student_id = ?';
  db.query(query, [student_id], (err, results) => {
    if (err || results.length === 0) {
      return res.status(500).json({ error: 'Student not found' });
    }

    const student = results[0];
    
    // Generate dummy UPI payment string
    const transactionId = `TXN${Date.now()}${student_id}`;
    const upiString = `upi://pay?pa=mess@college&pn=College Mess&am=${amount}&tn=Mess Bill Payment&tr=${transactionId}`;

    res.json({
      success: true,
      qr_data: upiString,
      transaction_id: transactionId,
      student_name: student.name,
      amount: amount,
      payment_for: `Mess Bill - ${bill_id}`
    });
  });
});

// Process payment
app.post('/api/payment/process', (req, res) => {
  const { bill_id, student_id, amount, transaction_id } = req.body;

  if (!bill_id || !student_id || !amount || !transaction_id) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Insert payment history
  const paymentQuery = `
    INSERT INTO payment_history (bill_id, student_id, amount, payment_method, transaction_id)
    VALUES (?, ?, ?, 'UPI', ?)
  `;

  db.query(paymentQuery, [bill_id, student_id, amount, transaction_id], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Payment processing failed' });
    }

    res.json({
      success: true,
      message: 'Payment processed successfully',
      transaction_id: transaction_id
    });
  });
});

// Get payment history
app.get('/api/student/:student_id/payments', (req, res) => {
  const { student_id } = req.params;

  const query = `
    SELECT ph.*, mb.month, mb.year, mb.total_amount
    FROM payment_history ph
    JOIN monthly_bill mb ON ph.bill_id = mb.bill_id
    WHERE ph.student_id = ?
    ORDER BY ph.payment_date DESC
  `;

  db.query(query, [student_id], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// ============================================
// REPORTS & ANALYTICS
// ============================================

// Get department-wise summary
app.get('/api/reports/department-summary', (req, res) => {
  const query = `
    SELECT 
      department,
      COUNT(*) as total_students,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_students
    FROM students
    GROUP BY department
  `;

  db.query(query, (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// Get outstanding bills
app.get('/api/reports/outstanding-bills', (req, res) => {
  const query = `
    SELECT * FROM vw_outstanding_bills
    ORDER BY days_pending DESC
  `;

  db.query(query, (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
