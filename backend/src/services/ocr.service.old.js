// import Tesseract from 'tesseract.js';
// import sharp from 'sharp';
// import pdfParse from 'pdf-parse-fork';
// import { PDFDocument } from 'pdf-lib';

// class OCRService {
//   constructor() {
//     this.worker = null;
//   }

//   /**
//    * Initialize Tesseract worker
//    */
//   async initialize() {
//     if (!this.worker) {
//       this.worker = await Tesseract.createWorker('eng');
//     }
//   }

//   /**
//    * Extract text from image buffer
//    */
//   async extractFromImage(buffer) {
//     try {
//       await this.initialize();

//       // OPTIMIZED: Better preprocessing for accuracy while maintaining speed
//       const processedImage = await sharp(buffer)
//         .resize({ width: 2000, withoutEnlargement: true }) // Increased from 1600 for better OCR
//         .grayscale()
//         .normalize()
//         .sharpen({ sigma: 1.5 }) // More aggressive sharpening
//         .threshold(128) // Add threshold to improve text contrast
//         .png() // PNG for lossless quality (better than JPEG for text)
//         .toBuffer();

//       const { data } = await this.worker.recognize(processedImage);
      
//       return {
//         text: data.text,
//         confidence: data.confidence / 100, // Convert to 0-1 scale
//       };
//     } catch (error) {
//       console.error('OCR image error:', error);
//       throw new Error(`Failed to extract text from image: ${error.message}`);
//     }
//   }

//   /**
//    * Extract text from PDF buffer
//    */
//   async extractFromPDF(buffer) {
//     try {
//       // 1) First attempt: direct text extraction
//       const data = await pdfParse(buffer);
      
//       // Check if text was actually extracted
//       const hasText = data.text && data.text.trim().length > 0;
//       if (hasText) {
//         return {
//           text: data.text || '',
//           confidence: 0.9,
//           pages: data.numpages || 1,
//         };
//       }

//       // 2) If no text, try to repair PDF and retry (fix bad xref etc.)
//       try {
//         const repaired = await this._repairPdf(buffer);
//         if (repaired) {
//           const reparsed = await pdfParse(repaired);
//           const hasReparsedText = reparsed.text && reparsed.text.trim().length > 0;
//           if (hasReparsedText) {
//             return {
//               text: reparsed.text || '',
//               confidence: 0.85,
//               pages: reparsed.numpages || 1,
//             };
//           }
//         }
//       } catch (e) {
//         // fall through to OCR fallback
//       }

//       // 3) Fallback: rasterize first few pages to images and OCR
//       const ocrResult = await this._ocrPdfByRasterization(buffer, 3, 180);
//       return ocrResult;
//     } catch (error) {
//       console.error('OCR PDF error:', error?.message || error);
//       // Attempt repair on known parser issues, then OCR fallback
//       try {
//         const repaired = await this._repairPdf(buffer);
//         if (repaired) {
//           try {
//             const reparsed = await pdfParse(repaired);
//             const hasReparsedText = reparsed.text && reparsed.text.trim().length > 0;
//             if (hasReparsedText) {
//               return {
//                 text: reparsed.text || '',
//                 confidence: 0.85,
//                 pages: reparsed.numpages || 1,
//               };
//             }
//           } catch (_) {
//             // ignore and try rasterization
//           }
//           return await this._ocrPdfByRasterization(repaired, 3, 180);
//         }
//       } catch (_) {
//         // ignore and return low confidence
//       }

//       return { text: '', confidence: 0.2, pages: 0 };
//     }
//   }

//   async _repairPdf(buffer) {
//     try {
//       const src = await PDFDocument.load(buffer, { ignoreEncryption: true, throwOnInvalidObject: false });
//       const out = await PDFDocument.create();
//       const pages = await out.copyPages(src, src.getPageIndices());
//       pages.forEach(p => out.addPage(p));
//       const repaired = await out.save();
//       return Buffer.from(repaired);
//     } catch (e) {
//       // Could not repair
//       return null;
//     }
//   }

//   async _ocrPdfByRasterization(buffer, maxPages = 3, dpi = 180) {
//     try {
//       await this.initialize();

//       // Use sharp to rasterize first N pages (if PDF support compiled)
//       const meta = await sharp(buffer, { density: dpi }).metadata();
//       const pages = Math.min(meta.pages || 1, maxPages);

//       let combinedText = '';
//       let confidences = [];

//       for (let i = 0; i < pages; i++) {
//         const pageImage = await sharp(buffer, { density: dpi, page: i })
//           .png()
//           .toBuffer();

//         const processed = await sharp(pageImage)
//           .resize({ width: 1800, withoutEnlargement: true })
//           .grayscale()
//           .normalize()
//           .sharpen()
//           .toBuffer();

//         const { data } = await this.worker.recognize(processed);
//         combinedText += (data.text || '') + '\n';
//         confidences.push((data.confidence || 0) / 100);
//       }

//       const avgConf = confidences.length
//         ? confidences.reduce((a, b) => a + b, 0) / confidences.length
//         : 0.35;

//       return { text: combinedText.trim(), confidence: Math.max(0.3, avgConf), pages };
//     } catch (e) {
//       // If sharp cannot handle PDF input in this environment, return low confidence
//       console.error('OCR rasterization fallback failed:', e?.message || e);
//       return { text: '', confidence: 0.25, pages: 0 };
//     }
//   }

//   /**
//    * Main method to extract text from any document
//    */
//   async extractText(buffer, fileType) {
//     const startTime = Date.now();
    
//     let result;
//     // simple sniff for PDF if mimetype not reliable
//     const isPdf = fileType === 'application/pdf' || this._looksLikePdf(buffer);

//     if (isPdf) {
//       result = await this.extractFromPDF(buffer);
//     } else if (['image/jpeg', 'image/jpg', 'image/png'].includes(fileType)) {
//       result = await this.extractFromImage(buffer);
//     } else {
//       throw new Error(`Unsupported file type: ${fileType}`);
//     }

//     const processingTime = Date.now() - startTime;
    
//     return {
//       ...result,
//       processing_time_ms: processingTime,
//     };
//   }

//   _looksLikePdf(buffer) {
//     if (!buffer || buffer.length < 5) return false;
//     const header = buffer.subarray(0, 5).toString('ascii');
//     return header === '%PDF-';
//   }

//   /**
//    * Validate if extracted text is legible
//    */
//   isTextLegible(text, minLength = 50) {
//     if (!text || text.trim().length < minLength) {
//       return false;
//     }

//     // Check if text has reasonable amount of readable content
//     const alphanumericRatio = (text.match(/[a-zA-Z0-9]/g) || []).length / text.length;
//     return alphanumericRatio > 0.3; // At least 30% should be alphanumeric
//   }

//   /**
//    * Cleanup worker
//    */
//   async terminate() {
//     if (this.worker) {
//       await this.worker.terminate();
//       this.worker = null;
//     }
//   }
// }

// // Singleton instance
// const ocrService = new OCRService();

// export default ocrService;
