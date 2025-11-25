// ============================================
// MESS MANAGEMENT SYSTEM - SERVER.JS
// Complete Backend API with MySQL
// ============================================

const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const PORT = 5000;

// ============================================
// MIDDLEWARE CONFIGURATION
// ============================================
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ============================================
// MYSQL DATABASE CONNECTION
// ============================================
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',          // Change if needed
  password: '',          // Change if needed
  database: 'mess_management'
});

// Connect to Database
db.connect((err) => {
  if (err) {
    console.error('❌ Database connection failed:', err);
    return;
  }
  console.log('✅ MySQL Database Connected');
});

// ============================================
// HELPER FUNCTION: Calculate Day Status
// If at least 1 meal present → day_status = 'present'
// If all meals absent → day_status = 'leave'
// ============================================
function calculateDayStatus(breakfast, lunch, dinner) {
  if (breakfast === 'present' || lunch === 'present' || dinner === 'present') {
    return 'present';
  }
  return 'leave';
}

// ============================================
// API ROUTES
// ============================================

// --------------------------------------------
// 1. LOGIN API
// POST /api/login
// Body: { username, password }
// --------------------------------------------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  // Validate input
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  // Query to check credentials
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

    // If student, get student details
    if (user.role === 'student') {
      const studentQuery = 'SELECT * FROM students WHERE user_id = ?';
      db.query(studentQuery, [user.user_id], (err, studentResults) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        
        return res.json({
          success: true,
          user: {
            user_id: user.user_id,
            username: user.username,
            role: user.role,
            student_id: studentResults[0]?.student_id,
            name: studentResults[0]?.name,
            department: studentResults[0]?.department,
            year: studentResults[0]?.year,
            room_no: studentResults[0]?.room_no
          }
        });
      });
    } else {
      // Admin login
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

// --------------------------------------------
// 2. GET ALL STUDENTS (Admin)
// GET /api/students
// --------------------------------------------
app.get('/api/students', (req, res) => {
  const query = `
    SELECT s.*, u.username 
    FROM students s 
    JOIN users u ON s.user_id = u.user_id 
    ORDER BY s.name
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('Get students error:', err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// --------------------------------------------
// 3. GET ATTENDANCE FOR A DATE (Admin)
// GET /api/attendance/:date
// --------------------------------------------
app.get('/api/attendance/:date', (req, res) => {
  const { date } = req.params;
  
  const query = `
    SELECT a.*, s.name, s.department, s.room_no
    FROM attendance a
    JOIN students s ON a.student_id = s.student_id
    WHERE a.date = ?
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

// --------------------------------------------
// 4. UPDATE ATTENDANCE (Admin)
// POST /api/attendance/update
// Body: { student_id, date, meal_type, status }
// meal_type: 'breakfast' | 'lunch' | 'dinner'
// status: 'present' | 'absent'
// --------------------------------------------
app.post('/api/attendance/update', (req, res) => {
  const { student_id, date, meal_type, status } = req.body;

  // Validate input
  if (!student_id || !date || !meal_type || !status) {
    return res.status(400).json({ error: 'All fields required' });
  }

  // Check if attendance record exists for this date
  const checkQuery = 'SELECT * FROM attendance WHERE student_id = ? AND date = ?';
  
  db.query(checkQuery, [student_id, date], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (results.length === 0) {
      // Create new attendance record
      const insertQuery = `
        INSERT INTO attendance (student_id, date, breakfast, lunch, dinner, day_status)
        VALUES (?, ?, 'absent', 'absent', 'absent', 'leave')
      `;
      
      db.query(insertQuery, [student_id, date], (err) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        
        // Now update the specific meal
        updateMeal(student_id, date, meal_type, status, res);
      });
    } else {
      // Update existing record
      updateMeal(student_id, date, meal_type, status, res);
    }
  });
});

// Helper function to update meal attendance
function updateMeal(student_id, date, meal_type, status, res) {
  // First, get current attendance
  const getQuery = 'SELECT * FROM attendance WHERE student_id = ? AND date = ?';
  
  db.query(getQuery, [student_id, date], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    const current = results[0];
    const breakfast = meal_type === 'breakfast' ? status : current.breakfast;
    const lunch = meal_type === 'lunch' ? status : current.lunch;
    const dinner = meal_type === 'dinner' ? status : current.dinner;
    const day_status = calculateDayStatus(breakfast, lunch, dinner);

    // Update attendance
    const updateQuery = `
      UPDATE attendance 
      SET ${meal_type} = ?, day_status = ?
      WHERE student_id = ? AND date = ?
    `;
    
    db.query(updateQuery, [status, day_status, student_id, date], (err) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ success: true, message: 'Attendance updated' });
    });
  });
}

// --------------------------------------------
// 5. BULK ATTENDANCE UPDATE (Admin)
// POST /api/attendance/bulk-update
// Body: { date, meal_type, updates: [{student_id, status}] }
// --------------------------------------------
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
    
    // Check if record exists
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
        // Insert new record
        const insertQuery = `
          INSERT INTO attendance (student_id, date, breakfast, lunch, dinner, day_status)
          VALUES (?, ?, 'absent', 'absent', 'absent', 'leave')
        `;
        
        db.query(insertQuery, [student_id, date], (err) => {
          if (err) {
            errors.push({ student_id, error: err.message });
          }
          updateMealBulk(student_id, date, meal_type, status, errors, () => {
            completed++;
            if (completed === total) {
              return res.json({ success: true, errors });
            }
          });
        });
      } else {
        updateMealBulk(student_id, date, meal_type, status, errors, () => {
          completed++;
          if (completed === total) {
            return res.json({ success: true, errors });
          }
        });
      }
    });
  });
});

function updateMealBulk(student_id, date, meal_type, status, errors, callback) {
  const getQuery = 'SELECT * FROM attendance WHERE student_id = ? AND date = ?';
  
  db.query(getQuery, [student_id, date], (err, results) => {
    if (err) {
      errors.push({ student_id, error: err.message });
      return callback();
    }

    const current = results[0];
    const breakfast = meal_type === 'breakfast' ? status : current.breakfast;
    const lunch = meal_type === 'lunch' ? status : current.lunch;
    const dinner = meal_type === 'dinner' ? status : current.dinner;
    const day_status = calculateDayStatus(breakfast, lunch, dinner);

    const updateQuery = `
      UPDATE attendance 
      SET ${meal_type} = ?, day_status = ?
      WHERE student_id = ? AND date = ?
    `;
    
    db.query(updateQuery, [status, day_status, student_id, date], (err) => {
      if (err) {
        errors.push({ student_id, error: err.message });
      }
      callback();
    });
  });
}

// --------------------------------------------
// 6. GET STUDENT ATTENDANCE (Student View)
// GET /api/student/:student_id/attendance?month=8&year=2024
// --------------------------------------------
app.get('/api/student/:student_id/attendance', (req, res) => {
  const { student_id } = req.params;
  const { month, year } = req.query;

  let query = `
    SELECT * FROM attendance 
    WHERE student_id = ?
  `;
  const params = [student_id];

  if (month && year) {
    query += ' AND MONTH(date) = ? AND YEAR(date) = ?';
    params.push(month, year);
  }

  query += ' ORDER BY date DESC';

  db.query(query, params, (err, results) => {
    if (err) {
      console.error('Get student attendance error:', err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// --------------------------------------------
// 7. CALCULATE MONTHLY BILL (Student/Admin)
// GET /api/student/:student_id/bill?month=8&year=2024
// --------------------------------------------
app.get('/api/student/:student_id/bill', (req, res) => {
  const { student_id } = req.params;
  const { month, year } = req.query;

  if (!month || !year) {
    return res.status(400).json({ error: 'Month and year required' });
  }

  // Get attendance for the month
  const query = `
    SELECT * FROM attendance 
    WHERE student_id = ? AND MONTH(date) = ? AND YEAR(date) = ?
  `;

  db.query(query, [student_id, month, year], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Calculate total days in month
    const totalDaysInMonth = new Date(year, month, 0).getDate();
    
    // Count leave days
    const leaveDays = results.filter(r => r.day_status === 'leave').length;
    const presentDays = results.filter(r => r.day_status === 'present').length;
    
    // Bill calculation
    const amountPerDay = 108;
    let totalAmount = totalDaysInMonth * amountPerDay;

    // If leave days >= 5, deduct leave amount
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

// --------------------------------------------
// 8. SAVE MONTHLY BILL (Admin)
// POST /api/bill/save
// Body: { student_id, month, year }
// --------------------------------------------
app.post('/api/bill/save', (req, res) => {
  const { student_id, month, year } = req.body;

  if (!student_id || !month || !year) {
    return res.status(400).json({ error: 'All fields required' });
  }

  // Check if bill already exists
  const checkQuery = `
    SELECT * FROM monthly_bill 
    WHERE student_id = ? AND month = ? AND year = ?
  `;

  db.query(checkQuery, [student_id, month, year], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Get attendance data
    const attendanceQuery = `
      SELECT * FROM attendance 
      WHERE student_id = ? AND MONTH(date) = ? AND YEAR(date) = ?
    `;

    db.query(attendanceQuery, [student_id, month, year], (err, attendance) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      const totalDaysInMonth = new Date(year, month, 0).getDate();
      const leaveDays = attendance.filter(r => r.day_status === 'leave').length;
      const presentDays = attendance.filter(r => r.day_status === 'present').length;
      const amountPerDay = 108;
      let totalAmount = totalDaysInMonth * amountPerDay;

      if (leaveDays >= 5) {
        totalAmount = totalAmount - (leaveDays * amountPerDay);
      }

      if (results.length === 0) {
        // Insert new bill
        const insertQuery = `
          INSERT INTO monthly_bill 
          (student_id, month, year, total_days, leave_days, present_days, amount_per_day, total_amount)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        
        db.query(insertQuery, [student_id, month, year, totalDaysInMonth, leaveDays, presentDays, amountPerDay, totalAmount], (err) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }
          res.json({ success: true, message: 'Bill saved' });
        });
      } else {
        // Update existing bill
        const updateQuery = `
          UPDATE monthly_bill 
          SET total_days = ?, leave_days = ?, present_days = ?, total_amount = ?
          WHERE student_id = ? AND month = ? AND year = ?
        `;
        
        db.query(updateQuery, [totalDaysInMonth, leaveDays, presentDays, totalAmount, student_id, month, year], (err) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }
          res.json({ success: true, message: 'Bill updated' });
        });
      }
    });
  });
});

// --------------------------------------------
// 9. GET BILL HISTORY (Student)
// GET /api/student/:student_id/bill-history
// --------------------------------------------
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

// --------------------------------------------
// 10. GET ALL BILLS FOR A MONTH (Admin)
// GET /api/bills?month=8&year=2024
// --------------------------------------------
app.get('/api/bills', (req, res) => {
  const { month, year } = req.query;

  let query = `
    SELECT mb.*, s.name, s.department, s.room_no
    FROM monthly_bill mb
    JOIN students s ON mb.student_id = s.student_id
  `;
  const params = [];

  if (month && year) {
    query += ' WHERE mb.month = ? AND mb.year = ?';
    params.push(month, year);
  }

  query += ' ORDER BY s.name';

  db.query(query, params, (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(results);
  });
});

// ============================================
// START SERVER
// ============================================
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});