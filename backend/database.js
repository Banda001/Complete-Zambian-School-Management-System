const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'school_management.db');

class Database {
    constructor() {
        this.db = new sqlite3.Database(dbPath, (err) => {
            if (err) {
                console.error('Error opening database:', err.message);
            } else {
                console.log('Connected to SQLite database.');
                this.initTables();
            }
        });
    }

    initTables() {
        // Users table for authentication
        this.db.run(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'headteacher', 'accounts')),
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                email TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Grades table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS grades (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                grade_name TEXT UNIQUE NOT NULL (e.g., 'Grade 8', 'Grade 9')
            )
        `);

        // Classes table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS classes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                class_name TEXT UNIQUE NOT NULL (e.g., '10A', '10B'),
                grade_id INTEGER,
                FOREIGN KEY (grade_id) REFERENCES grades(id)
            )
        `);

        // Students table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS students (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id TEXT UNIQUE NOT NULL,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
                grade_id INTEGER,
                class_id INTEGER,
                date_of_birth DATE,
                enrollment_date DATE,
                status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
                FOREIGN KEY (grade_id) REFERENCES grades(id),
                FOREIGN KEY (class_id) REFERENCES classes(id)
            )
        `);

        // Subjects table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS subjects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subject_name TEXT NOT NULL,
                grade_id INTEGER,
                teacher_id INTEGER,
                FOREIGN KEY (grade_id) REFERENCES grades(id),
                FOREIGN KEY (teacher_id) REFERENCES users(id)
            )
        `);

        // Terms table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS terms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                term_name TEXT UNIQUE NOT NULL (e.g., 'Term 1', 'Term 2', 'Term 3'),
                academic_year TEXT NOT NULL,
                is_active BOOLEAN DEFAULT 0
            )
        `);

        // Marks table for continuous assessment
        this.db.run(`
            CREATE TABLE IF NOT EXISTS marks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER,
                subject_id INTEGER,
                term_id INTEGER,
                test_score INTEGER DEFAULT 0 CHECK (test_score >= 0 AND test_score <= 100),
                assignment_score INTEGER DEFAULT 0 CHECK (assignment_score >= 0 AND assignment_score <= 100),
                quiz_score INTEGER DEFAULT 0 CHECK (quiz_score >= 0 AND quiz_score <= 100),
                midterm_score INTEGER DEFAULT 0 CHECK (midterm_score >= 0 AND midterm_score <= 100),
                final_exam_score INTEGER DEFAULT 0 CHECK (final_exam_score >= 0 AND final_exam_score <= 100),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_id) REFERENCES students(id),
                FOREIGN KEY (subject_id) REFERENCES subjects(id),
                FOREIGN KEY (term_id) REFERENCES terms(id),
                UNIQUE(student_id, subject_id, term_id)
            )
        `);

        // Results table for calculated results
        this.db.run(`
            CREATE TABLE IF NOT EXISTS results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER,
                subject_id INTEGER,
                term_id INTEGER,
                CA_total INTEGER DEFAULT 0,
                CA_percentage REAL DEFAULT 0,
                final_mark REAL DEFAULT 0,
                grade TEXT CHECK (grade IN ('A', 'B', 'C', 'D', 'E', 'F')),
                subject_position INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_id) REFERENCES students(id),
                FOREIGN KEY (subject_id) REFERENCES subjects(id),
                FOREIGN KEY (term_id) REFERENCES terms(id),
                UNIQUE(student_id, subject_id, term_id)
            )
        `);

        // Overall results table for class positions
        this.db.run(`
            CREATE TABLE IF NOT EXISTS overall_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER,
                term_id INTEGER,
                average_mark REAL DEFAULT 0,
                class_position INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_id) REFERENCES students(id),
                FOREIGN KEY (term_id) REFERENCES terms(id),
                UNIQUE(student_id, term_id)
            )
        `);

        // Comments table for report cards
        this.db.run(`
            CREATE TABLE IF NOT EXISTS comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER,
                term_id INTEGER,
                teacher_comment TEXT,
                headteacher_comment TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_id) REFERENCES students(id),
                FOREIGN KEY (term_id) REFERENCES terms(id),
                UNIQUE(student_id, term_id)
            )
        `);

        console.log('Database tables initialized successfully.');
        this.seedDefaultData();
    }

    seedDefaultData() {
        // Insert default grades
        const grades = ['Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
        grades.forEach(grade => {
            this.db.run('INSERT OR IGNORE INTO grades (grade_name) VALUES (?)', [grade]);
        });

        // Insert default terms
        const terms = ['Term 1', 'Term 2', 'Term 3'];
        const currentYear = new Date().getFullYear();
        terms.forEach(term => {
            this.db.run('INSERT OR IGNORE INTO terms (term_name, academic_year) VALUES (?, ?)', 
                [term, `${currentYear}-${currentYear + 1}`]);
        });

        // Create default admin user (password: admin123)
        const bcrypt = require('bcryptjs');
        const hashedPassword = bcrypt.hashSync('admin123', 10);
        this.db.run(`
            INSERT OR IGNORE INTO users 
            (username, password, role, first_name, last_name, email) 
            VALUES (?, ?, ?, ?, ?, ?)
        `, ['admin', hashedPassword, 'admin', 'System', 'Administrator', 'admin@school.zm']);

        console.log('Default data seeded successfully.');
    }

    getDatabase() {
        return this.db;
    }

    close() {
        this.db.close((err) => {
            if (err) {
                console.error('Error closing database:', err.message);
            } else {
                console.log('Database connection closed.');
            }
        });
    }
}

module.exports = new Database();
