const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const { google } = require('googleapis');
const qrcode = require('qrcode');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));


// ================= GOOGLE SHEETS SETUP =================
const setupGoogleSheets = async () => {
    try {
        const auth = new google.auth.GoogleAuth({
            keyFile: path.join(__dirname, 'google_sheet_key.json'),
            scopes: ['https://www.googleapis.com/auth/spreadsheets'],
        });

        const client = await auth.getClient();
        return google.sheets({ version: 'v4', auth: client });

    } catch (e) {
        console.error("Google Sheets init failed:", e.message);
        return null;
    }
};


// ================= EMAIL SETUP =================
const createTransporter = () => {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        console.warn("SMTP not configured.");
        return null;
    }

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: process.env.SMTP_PORT || 465,
        secure: true,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        }
    });
};


// ================= SUBMIT FORM =================
app.post('/api/submit', async (req, res) => {
    const { fullName, email, phone, course, message } = req.body;

    console.log("Form Data Received:", req.body);

    // ===== 1. GOOGLE SHEETS =====
    try {
        const sheets = await setupGoogleSheets();

        if (sheets && process.env.GOOGLE_SHEET_ID) {
            await sheets.spreadsheets.values.append({
                spreadsheetId: process.env.GOOGLE_SHEET_ID,
                range: 'Sheet1!A:F',
                valueInputOption: 'USER_ENTERED',
                requestBody: {
                    values: [
                        [fullName, email, phone, course, message, new Date().toLocaleString()]
                    ]
                }
            });

            console.log("✅ Saved to Google Sheets");
        } else {
            console.warn("⚠ Google Sheets not configured");
        }

    } catch (error) {
        console.error("❌ Google Sheets Error:", error.message);
    }


    // ===== 2. EMAIL =====
    try {
        const transporter = createTransporter();

        if (transporter) {
            const mailOptions = {
                from: process.env.SMTP_USER,
                to: (process.env.ADMIN_EMAILS || process.env.SMTP_USER).split(','),
                subject: '🚀 New Admission Form Submission',
                html: `
                    <div style="font-family: Arial; padding: 20px;">
                        <h2 style="color:#0a0f6a;">New Form Submission</h2>
                        <p>User successfully submitted the form:</p>

                        <p><b>Name:</b> ${fullName}</p>
                        <p><b>Email:</b> ${email}</p>
                        <p><b>Phone:</b> ${phone}</p>
                        <p><b>Course:</b> ${course}</p>
                        <p><b>Message:</b> ${message}</p>
                    </div>
                `
            };

            await transporter.sendMail(mailOptions);
            console.log("✅ Email Sent");

        } else {
            console.warn("⚠ Email skipped (SMTP not configured)");
        }

    } catch (error) {
        console.error("❌ Email Error:", error.message);
    }

    res.json({ success: true, message: 'Form submitted successfully!' });
});


// ================= ADMIN DATA =================
app.get('/api/data', async (req, res) => {
    try {
        const sheets = await setupGoogleSheets();

        if (sheets && process.env.GOOGLE_SHEET_ID) {
            const response = await sheets.spreadsheets.values.get({
                spreadsheetId: process.env.GOOGLE_SHEET_ID,
                range: 'Sheet1!A:F',
            });

            return res.json({
                success: true,
                data: response.data.values || []
            });
        }

        res.json({
            success: false,
            message: "Google Sheets not configured"
        });

    } catch (error) {
        console.error("❌ Fetch Error:", error.message);
        res.status(500).json({ success: false });
    }
});


// ================= QR CODE =================
app.get('/api/qr', async (req, res) => {
    try {
        const formUrl = process.env.HOST_URL || 'http://localhost:3000/';

        const qrImage = await qrcode.toDataURL(formUrl, {
            color: {
                dark: '#0a0f6a',
                light: '#ffffff'
            }
        });

        res.json({ success: true, qrCodeUrl: qrImage });

    } catch (error) {
        console.error("QR Error:", error.message);
        res.status(500).json({ success: false });
    }
});


// ================= ROUTES =================
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


// ================= SERVER =================
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});