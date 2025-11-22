import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage } from '@langchain/core/messages';
import sharp from 'sharp';
import pdfParse from 'pdf-parse-fork';
import { PDFDocument } from 'pdf-lib';
import dotenv from 'dotenv';

dotenv.config();

class OCRService {
  constructor() {
    // Use LangChain for better tracing and monitoring
    // Note: gpt-4o-mini-2024-07-18 supports vision
    this.visionModel = new ChatOpenAI({
      modelName: process.env.VISION_MODEL || "gpt-4o-2024-08-06", // Use gpt-4o for vision
      temperature: 0,
      maxTokens: 1500, // Reduced for faster response
      timeout: 12000,
    });
  }

  /**
   * Extract text from image using LangChain Vision API (optimized)
   */
  async extractWithVision(buffer) {
    try {
      const startVision = Date.now();
      
      // Convert buffer to base64
      const base64Image = buffer.toString('base64');
      const mimeType = this._detectImageMimeType(buffer);
      
      // Optimized prompt - shorter, faster
      const message = new HumanMessage({
        content: [
          {
            type: "text",
            text: "Extract all text from this medical bill. Return only the raw text, preserving numbers and layout."
          },
          {
            type: "image_url",
            image_url: {
              url: `data:${mimeType};base64,${base64Image}`,
              detail: "auto" // "auto" is faster than "high"
            }
          }
        ]
      });

      const response = await this.visionModel.invoke([message]);
      const extractedText = response.content || '';
      
      return {
        text: extractedText,
        confidence: 0.95,
        engine: 'langchain-vision'
      };
    } catch (error) {
      console.error('Vision API error:', error.message);
      throw error;
    }
  }

  /**
   * Convert PDF page to image for Vision API processing (optimized)
   */
  async convertPdfPageToImage(pdfBuffer, pageNumber = 0, dpi = 150) {
    try {
      // Lower DPI for faster processing (150 vs 200)
      const image = await sharp(pdfBuffer, { 
        density: dpi, 
        page: pageNumber 
      })
        .png()
        .toBuffer();
      
      return image;
    } catch (error) {
      throw new Error(`Failed to convert PDF page to image: ${error.message}`);
    }
  }

  /**
   * Extract text from image buffer using Vision (optimized)
   */
  async extractFromImage(buffer) {
    try {
      // Minimal preprocessing - just resize if needed (faster)
      const processedImage = await sharp(buffer)
        .resize({ width: 1600, withoutEnlargement: true })
        .png()
        .toBuffer();

      return await this.extractWithVision(processedImage);
    } catch (error) {
      console.error('Vision OCR failed:', error.message);
      throw new Error(`Failed to extract text from image: ${error.message}`);
    }
  }

  /**
   * Detect image MIME type from buffer
   */
  _detectImageMimeType(buffer) {
    // Check magic numbers
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
      return 'image/jpeg';
    }
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
      return 'image/png';
    }
    return 'image/png'; // Default
  }

  /**
   * Extract text from PDF buffer using Vision API or text extraction
   */
  async extractFromPDF(buffer) {
    try {
      // 1) First attempt: direct text extraction (fastest for text-based PDFs)
      try {
        const data = await pdfParse(buffer);
        
        // Check if text was actually extracted
        const hasText = data.text && data.text.trim().length > 0;
        if (hasText) {
          return {
            text: data.text || '',
            confidence: 0.9,
            pages: data.numpages || 1,
            engine: 'pdf-parse'
          };
        }
      } catch (parseError) {
        // Try to repair PDF with XRef issues
        try {
          const repaired = await this._repairPdf(buffer);
          if (repaired) {
            const reparsed = await pdfParse(repaired);
            const hasReparsedText = reparsed.text && reparsed.text.trim().length > 0;
            if (hasReparsedText) {
              return {
                text: reparsed.text || '',
                confidence: 0.85,
                pages: reparsed.numpages || 1,
                engine: 'pdf-parse-repaired'
              };
            }
          }
        } catch (repairError) {
          // Fallback to Vision API
        }
      }

      // 2) If no embedded text or parse failed, use Vision API on PDF pages
      try {
        // Try to load PDF with lenient settings
        let pdfDoc;
        try {
          pdfDoc = await PDFDocument.load(buffer, { 
            ignoreEncryption: true, 
            throwOnInvalidObject: false,
            updateMetadata: false 
          });
        } catch (loadError) {
          // If loading fails, try to repair first
          const repaired = await this._repairPdf(buffer);
          if (!repaired) {
            throw new Error('Cannot load or repair PDF');
          }
          pdfDoc = await PDFDocument.load(repaired, { 
            ignoreEncryption: true, 
            throwOnInvalidObject: false 
          });
          buffer = repaired; // Use repaired buffer for image conversion
        }
        
        const numPages = pdfDoc.getPageCount();
        const maxPages = Math.min(numPages, 10); // Limit to 10 pages to control costs
        
        const allTexts = [];
        
        for (let i = 0; i < maxPages; i++) {
          try {
            const pageImage = await this.convertPdfPageToImage(buffer, i, 200);
            const result = await this.extractWithVision(pageImage);
            
            if (result.text && result.text.trim()) {
              allTexts.push(result.text);
            }
          } catch (pageError) {
            console.error(`Error processing page ${i + 1}:`, pageError.message);
          }
        }
        
        const combinedText = allTexts.join('\n\n');
        
        return {
          text: combinedText,
          confidence: 0.95,
          pages: maxPages,
          engine: 'openai-vision'
        };
      } catch (visionError) {
        console.error('Vision API processing failed:', visionError.message);
        return { text: '', confidence: 0.2, pages: 0, engine: 'none' };
      }
    } catch (error) {
      console.error('OCR PDF error:', error?.message || error);
      return { text: '', confidence: 0.2, pages: 0, engine: 'error' };
    }
  }

  async _repairPdf(buffer) {
    try {
      const src = await PDFDocument.load(buffer, { 
        ignoreEncryption: true, 
        throwOnInvalidObject: false,
        updateMetadata: false
      });
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach(p => out.addPage(p));
      const repaired = await out.save();
      return Buffer.from(repaired);
    } catch (e) {
      console.error('PDF repair failed:', e.message);
      return null;
    }
  }

  /**
   * Main method to extract text from any document
   */
  async extractText(buffer, fileType) {
    const startTime = Date.now();
    
    let result;
    // simple sniff for PDF if mimetype not reliable
    const isPdf = fileType === 'application/pdf' || this._looksLikePdf(buffer);

    if (isPdf) {
      result = await this.extractFromPDF(buffer);
    } else if (['image/jpeg', 'image/jpg', 'image/png'].includes(fileType)) {
      result = await this.extractFromImage(buffer);
    } else {
      throw new Error(`Unsupported file type: ${fileType}`);
    }

    const processingTime = Date.now() - startTime;
    
    return {
      ...result,
      processing_time_ms: processingTime,
    };
  }

  _looksLikePdf(buffer) {
    if (!buffer || buffer.length < 5) return false;
    const header = buffer.subarray(0, 5).toString('ascii');
    return header === '%PDF-';
  }

  /**
   * Validate if extracted text is legible
   */
  isTextLegible(text, minLength = 50) {
    if (!text || text.trim().length < minLength) {
      return false;
    }

    // Check if text has reasonable amount of readable content
    const alphanumericRatio = (text.match(/[a-zA-Z0-9]/g) || []).length / text.length;
    return alphanumericRatio > 0.3; // At least 30% should be alphanumeric
  }
}

// Singleton instance
const ocrService = new OCRService();

export default ocrService;
