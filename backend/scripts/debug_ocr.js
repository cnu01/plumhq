import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ocrService from '../src/services/ocr.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function debugOCR() {
  const pngFile = path.join(__dirname, '../../test_documents/TC002/input/TC002_diagnostic_report.png');
  
  console.log('Reading file:', pngFile);
  const buffer = fs.readFileSync(pngFile);
  
  console.log('\nRunning OCR...');
  const result = await ocrService.extractText(buffer, 'image/png');
  
  console.log('\n================================================================================');
  console.log('OCR TEXT:');
  console.log('================================================================================');
  console.log(result.text);
  console.log('\n================================================================================');
  console.log('Confidence:', result.confidence);
  console.log('================================================================================');
  
  // Test amount extraction regex
  const amountMatch = result.text.match(/Total[^:]*Amount[:\s]*₹?\s*(\d+)/i);
  console.log('\nAmount regex match:', amountMatch);
  
  // Try better regex
  const amountMatch2 = result.text.match(/Total[^:]*Claim[^:]*Amount[:\s]*₹?\s*([\d,]+)/i);
  console.log('Better amount regex match:', amountMatch2);
  
  await ocrService.terminate();
}

debugOCR().catch(console.error);
