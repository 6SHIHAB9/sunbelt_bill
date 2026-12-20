
const express = require("express");
const axios = require("axios");
const PDFDocument = require("pdfkit");
const path = require("path");
const fs = require("fs");

require("dotenv").config();

const app = express();

app.use(express.json());

// ==========================================
// API KEY AUTHENTICATION
// ==========================================

function authenticateApiKey(req, res, next) {

    const apiKey = req.headers["x-api-key"];

    if (!process.env.SUNBELT_API_KEY) {
        return res.status(500).json({
            success: false,
            error: "API authentication configuration missing"
        });
    }

    if (!apiKey || apiKey !== process.env.SUNBELT_API_KEY) {
        return res.status(401).json({
            success: false,
            error: "Unauthorized. Invalid or missing API key."
        });
    }

    next();
}

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/", (req, res) => {
    res.json({
        message: "Sunbelt Rentals Bill API is running"
    });
});

// ==========================================
// FETCH RENTAL DETAILS
// ==========================================

async function getRental(agreement_id) {

    if (!process.env.DBFORGE_URL || !process.env.DBFORGE_API_KEY) {
        throw new Error("DBForge configuration missing");
    }

    console.log("Fetching rental:", agreement_id);

    const response = await axios.get(
        process.env.DBFORGE_URL,
        {
            params: { agreement_id },
            headers: {
                Authorization: `Bearer ${process.env.DBFORGE_API_KEY.trim()}`
            },
            timeout: 15000
        }
    );

    const rental = response.data.data?.[0];

    if (!rental) {
        return null;
    }

    return rental;
}

// ==========================================
// GENERATE DOWNLOAD URL
// ==========================================

app.post("/generate-bill", authenticateApiKey, async (req, res) => {

    try {

        const { agreement_id } = req.query;

        if (!agreement_id) {
            return res.status(400).json({
                success: false,
                error: "Agreement ID is required"
            });
        }

        const rental = await getRental(agreement_id);

        if (!rental) {
            return res.status(404).json({
                success: false,
                error: "Rental agreement not found"
            });
        }

        const download_url =
    `https://sunbelt-bill.onrender.com/download-bill?agreement_id=${encodeURIComponent(agreement_id)}`;

        res.json({
            success: true,
            agreement_id,
            download_url
        });

        console.log("Bill download URL generated:", agreement_id);

    } catch (error) {

        console.error("Generate URL Error:", error.message);

        res.status(500).json({
            success: false,
            error: "Failed to generate bill URL"
        });

    }

});

// ==========================================
// DOWNLOAD ORIGINAL DESIGNED PDF
// ==========================================

app.get("/download-bill", async (req, res) => {

    try {

        const { agreement_id } = req.query;

        if (!agreement_id) {
            return res.status(400).json({
                error: "Agreement ID is required"
            });
        }

        const rental = await getRental(agreement_id);

        if (!rental) {
            return res.status(404).json({
                error: "Rental agreement not found"
            });
        }

        // Validate Amount

        const total = Number(rental.total_amount);

        if (!Number.isFinite(total)) {
            return res.status(500).json({
                error: "Invalid rental amount"
            });
        }

        const formattedTotal = `Rs. ${total.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;

        // ==========================================
        // PDF CONFIGURATION
        // ==========================================

        const doc = new PDFDocument({
            size: "A4",
            margin: 0
        });

        res.setHeader("Content-Type", "application/pdf");

        res.setHeader(
            "Content-Disposition",
            `attachment; filename=bill-${agreement_id}.pdf`
        );

        doc.pipe(res);

        // Colors

        const green = "#00583D";
        const darkGreen = "#003B2B";
        const yellow = "#FFD500";
        const lightGray = "#F3F5F4";
        const darkText = "#26332E";
        const muted = "#718078";

        const pageWidth = 595.28;
        const margin = 40;

        // ==========================================
        // HEADER
        // ==========================================

        doc.rect(0, 0, pageWidth, 175)
            .fill(darkGreen);

        // Equipment Image

        const imagePath = path.join(
            __dirname,
            "../assets/sunbelt-equipment-hero.png"
        );

        if (fs.existsSync(imagePath)) {
            doc.image(imagePath, 330, 0, {
                width: 265,
                height: 155
            });
        }

        // Yellow Header Accent

        doc.rect(0, 155, pageWidth, 7)
            .fill(yellow);

        // Brand Icon

        doc.circle(65, 65, 25)
            .fill(yellow);

        doc.circle(65, 65, 10)
            .fill(darkGreen);

        // Brand Name

        doc.fillColor("#FFFFFF")
            .font("Helvetica-Bold")
            .fontSize(23)
            .text("SUNBELT", 105, 45);

        doc.fontSize(15)
            .text("RENTALS", 105, 73);

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor("#D7E6DF")
            .text("EQUIPMENT. SOLUTIONS. SUCCESS.", 105, 105);

        // Invoice Title

        doc.fillColor(darkText)
            .font("Helvetica-Bold")
            .fontSize(31)
            .text("RENTAL", margin, 195);

        doc.fillColor(green)
            .fontSize(37)
            .text("INVOICE", margin, 228);

        doc.font("Helvetica")
            .fontSize(11)
            .fillColor(muted)
            .text("Your Equipment Rental Details", margin, 275);

        // Invoice Reference Box

        doc.roundedRect(375, 205, 180, 75, 12)
            .fill(yellow);

        doc.fillColor(darkGreen)
            .font("Helvetica-Bold")
            .fontSize(9)
            .text("INVOICE REFERENCE", 390, 222);

        doc.fontSize(19)
            .text(rental.agreement_id, 390, 241);

        // Divider

        doc.rect(margin, 305, 515, 4)
            .fill(yellow);

        // ==========================================
        // RENTAL DETAILS
        // ==========================================

        let y = 335;

        doc.fillColor(green)
            .font("Helvetica-Bold")
            .fontSize(15)
            .text("RENTAL DETAILS", margin, y);

        y += 28;

        // Details Card

        doc.roundedRect(margin, y, 515, 125, 10)
            .fill(lightGray);

        // Vertical Divider

        doc.moveTo(297, y + 15)
            .lineTo(297, y + 110)
            .strokeColor("#D5DDD8")
            .stroke();

        const leftX = 60;
        const rightX = 320;

        // Agreement ID

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text("AGREEMENT ID", leftX, y + 18);

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(darkText)
            .text(rental.agreement_id, leftX, y + 34);

        // Customer ID

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text("CUSTOMER ID", leftX, y + 67);

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(darkText)
            .text(rental.customer_id, leftX, y + 83);

        // Start Date

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text("START DATE", rightX, y + 18);

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(darkText)
            .text(String(rental.start_date), rightX, y + 34);

        // Return Date

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text("RETURN DATE", rightX, y + 67);

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(darkText)
            .text(String(rental.return_date), rightX, y + 83);

        // ==========================================
        // RENTAL SUMMARY
        // ==========================================

        y += 155;

        doc.fillColor(green)
            .font("Helvetica-Bold")
            .fontSize(15)
            .text("RENTAL SUMMARY", margin, y);

        y += 30;

        // Table Header

        doc.roundedRect(margin, y, 515, 38, 5)
            .fill(yellow);

        doc.fillColor(darkGreen)
            .font("Helvetica-Bold")
            .fontSize(10);

        doc.text("EQUIPMENT ID", 55, y + 14);
        doc.text("QUANTITY", 265, y + 14);
        doc.text("AMOUNT", 430, y + 14);

        // Table Row

        y += 38;

        doc.rect(margin, y, 515, 48)
            .fill(lightGray);

        doc.fillColor(darkText)
            .font("Helvetica")
            .fontSize(11);

        doc.text(String(rental.equipment_id), 55, y + 18);
        doc.text(String(rental.quantity), 265, y + 18);
        doc.text(formattedTotal, 430, y + 18);

        // ==========================================
        // TOTAL AMOUNT
        // ==========================================

        y += 75;

        doc.roundedRect(285, y, 270, 90, 10)
            .fill(darkGreen);

        // Yellow Border

        doc.roundedRect(285, y, 270, 90, 10)
            .lineWidth(3)
            .strokeColor(yellow)
            .stroke();

        doc.fillColor("#FFFFFF")
            .font("Helvetica-Bold")
            .fontSize(11)
            .text("TOTAL RENTAL AMOUNT", 305, y + 17);

        doc.fillColor(yellow)
            .fontSize(23)
            .text(formattedTotal, 305, y + 42);

        // ==========================================
        // FOOTER
        // ==========================================

        doc.moveTo(margin, 750)
            .lineTo(555, 750)
            .strokeColor("#D5DDD8")
            .stroke();

        doc.fillColor(green)
            .font("Helvetica-Bold")
            .fontSize(13)
            .text(
                "Thank you for choosing Sunbelt Rentals!",
                margin,
                770,
                {
                    width: 515,
                    align: "center"
                }
            );

        doc.fillColor(muted)
            .font("Helvetica")
            .fontSize(9)
            .text(
                "We appreciate your business.",
                margin,
                792,
                {
                    width: 515,
                    align: "center"
                }
            );

        // Finish PDF

        doc.end();

        console.log("Invoice generated:", agreement_id);

    } catch (error) {

        console.error("Bill Generation Error:", error.message);

        if (error.response) {
            console.error("DBForge Status:", error.response.status);
            console.error("DBForge Error:", error.response.data);
        }

        if (!res.headersSent) {

            const status = error.response?.status === 401
                ? 502
                : 500;

            res.status(status).json({
                error: "Failed to generate rental bill",
                details: error.response?.data || error.message
            });

        } else {
            res.destroy(error);
        }

    }

});

// ==========================================
// START SERVER
// ==========================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
