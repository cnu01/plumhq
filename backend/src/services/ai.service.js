// ai.service.hardened.js
import { initializeLLM } from '../config/openai.js';
import { parseISO, isValid as isValidDate } from 'date-fns';

class AIService {
  constructor() {
    this.llm = null;
  }

  initialize() {
    if (!this.llm) {
      this.llm = initializeLLM();
    }
  }

  /**
   * Hardened extraction: LLM + deterministic verification + regex fallbacks
   * Returns: { data, confidence, fraudAnalysis }
   */
  async analyzeClaimComprehensive(ocrText, memberInfo = {}, memberHistory = {}) {
    this.initialize();

    // Keep OCR text raw but limit prompt size
    const contextSnippet = (ocrText || '').slice(0, 1200); // short preview for LLM

    // STRICT system + user instructions. Force JSON only. Temperature=0 for determinism.
    const systemInstructions = `
You are a strict data-extraction assistant. You MUST follow these rules EXACTLY:

1) Return ONLY valid JSON (no explanatory text).
2) DO NOT invent or guess values. If a value is NOT EXACTLY present in the document, return null.
3) For arrays, return only array of strings (no objects).
4) For numeric fields, return number or null (no strings).
5) For dates return "YYYY-MM-DD" or null.
6) If the document is only a prescription with no amounts, set all fees and total_amount to null.
7) Provide a short "evidence" object mapping each field to a short snippet (<=50 chars) taken verbatim from the document OR null if not present.
8) Output keys exactly as in the schema.

Output schema:
{
 "patient_name":"string or null",
 "patient_age": number or null,
 "treatment_date":"YYYY-MM-DD or null",
 "doctor_name":"string or null",
 "doctor_registration":"string or null",
 "hospital_name":"string or null",
 "diagnosis":"string or null",
 "medicines_prescribed":["string", ...] or [],
 "tests_ordered":["string", ...] or [],
 "procedures_performed":["string", ...] or [],
 "consultation_fee": number or null,
 "diagnostic_fee": number or null,
 "pharmacy_fee": number or null,
 "other_fees": number or null,
 "gst_amount": number or null,
 "total_amount": number or null,
 "bill_number":"string or null",
 "payment_mode":"string or null",
 "evidence": { "<field>": "snippet or null", ... }
}
`;

    const userPrompt = `
DOCUMENT_TEXT:
${contextSnippet}

Return JSON strictly following the schema above.
`;

    try {
      // LangChain/OpenAI LLM invoke - use deterministic settings
      const response = await this.llm.invoke(`${systemInstructions}\n\n${userPrompt}`, {
        temperature: 0,
        top_p: 1,
        max_tokens: 800,
      });
      
      // Extract raw content
      let content = response?.content ?? response;
      if (typeof content !== 'string') content = String(content);
      // raw response retained for parsing only (log removed)

      // Clean out Markdown code fences
      let jsonStr = content.replace(/```(?:json)?\n?/g, '').replace(/```\n?/g, '').trim();
      // Extract the first JSON object-like substring
      const match = jsonStr.match(/\{[\s\S]*\}/);
      jsonStr = match ? match[0] : jsonStr;

      // Robustly sanitize to valid JSON
      jsonStr = jsonStr
        // ensure keys are quoted: replace unquoted keys like key: with "key":
        .replace(/([,{]\s*)([A-Za-z0-9_]+)\s*:/g, '$1"$2":')
        // replace single quotes with double quotes
        .replace(/'/g, '"')
        // remove trailing commas before } or ]
        .replace(/,(\s*[}\]])/g, '$1');

      let extracted = {};
      try {
        extracted = JSON.parse(jsonStr);
      } catch (err) {
        // fallback: attempt to eval in a safe sandbox-like parsing (last resort)
        console.warn('AI JSON parse failed, falling back to minimal empty object', err.message);
        extracted = {};
      }

      // Ensure schema keys exist
      const schemaKeys = [
        'patient_name','patient_age','treatment_date','doctor_name','doctor_registration',
        'hospital_name','diagnosis','medicines_prescribed','tests_ordered','procedures_performed',
        'consultation_fee','diagnostic_fee','pharmacy_fee','other_fees','gst_amount','total_amount',
        'bill_number','payment_mode','evidence'
      ];
      for (const k of schemaKeys) {
        if (!(k in extracted)) {
          extracted[k] = (k.endsWith('_prescribed') || k.endsWith('_ordered') || k.endsWith('_performed')) ? [] : null;
        }
      }
      if (typeof extracted.evidence !== 'object' || extracted.evidence === null) {
        extracted.evidence = {};
      }

      // ------- Deterministic regex extractions (fallback / override) -------
      const evidence = { ...extracted.evidence };

      // Helpers
      const firstMatch = (pattern) => {
        const re = new RegExp(pattern, 'i');
        const m = re.exec(ocrText);
        return m ? m[0].trim() : null;
      };
      const findNumberLike = (num) => {
        if (!num && num !== 0) return null;
        const s = String(num);
        // Find same sequence of digits in OCR (allow , and .)
        const normalized = s.replace(/[, ]/g, '').replace(/\.\d+$/,''); // drop decimals for matching common formats
        const re = new RegExp(normalized.replace(/[-/\\^$*+?.()|[\]{}]/g,'\\$&'));
        const m = ocrText.match(re);
        return m ? m[0] : null;
      };
      const findDateLike = (candidate) => {
        if (!candidate) return null;
        // Try common formats in OCR: DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, DD MMM YYYY
        const datePatterns = [
          '\\d{4}-\\d{2}-\\d{2}',
          '\\d{2}[/-]\\d{2}[/-]\\d{4}',
          '\\d{1,2}\\s+[A-Za-z]{3,}\\s+\\d{4}',
          '\\d{1,2}\\s+[A-Za-z]{4,}\\s+\\d{4}'
        ];
        for (const p of datePatterns) {
          const re = new RegExp(p);
          const m = re.exec(ocrText);
          if (m) return m[0];
        }
        // fallback: try to parse candidate itself
        return candidate;
      };

      // Try to locate deterministic fields in OCR and use them as authoritative evidence
      // 1) Bill number
      if (!extracted.bill_number) {
        const billCandidate = firstMatch('(Bill No[:\\s]*[A-Za-z0-9-\\/]+|Invoice No[:\\s]*[A-Za-z0-9-\\/]+)');
        if (billCandidate) {
          extracted.bill_number = billCandidate.split(/[:\s]+/).pop().trim();
          evidence.bill_number = billCandidate.slice(0, 60);
        }
      } else {
        // verify bill exists verbatim
        const v = firstMatch(escapeForRegex(extracted.bill_number));
        if (!v) extracted.bill_number = null;
        else evidence.bill_number = v.slice(0,60);
      }

      // 2) Total / GST / Fees - regex numeric capture
      const amountPatterns = [
        'Total Amount[:\\s₹]*([0-9,\\.]+)',
        'Grand Total[:\\s₹]*([0-9,\\.]+)',
        'Total[:\\s₹]*([0-9,\\.]+)',
        'Amount[:\\s₹]*([0-9,\\.]+)'
      ];
      for (const p of amountPatterns) {
        const re = new RegExp(p,'i');
        const m = re.exec(ocrText);
        if (m && m[1]) {
          const raw = m[1].replace(/[,]/g,'').trim();
          const num = Number(raw);
          if (!isNaN(num)) {
            if (!extracted.total_amount) {
              extracted.total_amount = num;
              evidence.total_amount = `${m[0].slice(0,80)}`;
              break;
            }
          }
        }
      }

      // GST
      if (!extracted.gst_amount) {
        const g = firstMatch('(GST[:\\s₹]*[0-9,\\.]+|Tax[:\\s₹]*[0-9,\\.]+)');
        if (g) {
          const match = g.match(/([0-9,\.]+)/);
          if (match) {
            extracted.gst_amount = Number(match[1].replace(/,/g,''));
            evidence.gst_amount = g.slice(0,80);
          }
        }
      }

      // Doctor registration: look for 'Reg' patterns
      if (!extracted.doctor_registration && extracted.doctor_name) {
        const reg = firstMatch('(Reg\\.? No[:\\s]*[A-Za-z0-9\\-\\/]+|Reg No[:\\s]*[A-Za-z0-9\\-\\/]+|MCI[:\\s]*[A-Za-z0-9\\-\\/]+)');
        if (reg) {
          extracted.doctor_registration = reg.split(/[:\s]+/).pop().trim();
          evidence.doctor_registration = reg.slice(0,60);
        }
      } else if (extracted.doctor_registration) {
        const v = firstMatch(escapeForRegex(extracted.doctor_registration));
        if (!v) extracted.doctor_registration = null;
        else evidence.doctor_registration = v.slice(0,60);
      }

      // Dates: treatment_date validation
      if (extracted.treatment_date) {
        const dtSnippet = findDateLike(extracted.treatment_date);
        const parsed = parseISOStringToYYYYMMDD(extracted.treatment_date) || parseISOStringToYYYYMMDD(dtSnippet);
        if (parsed && isValidDate(parseISODate(parsed))) {
          extracted.treatment_date = parsed;
          evidence.treatment_date = dtSnippet ? dtSnippet.slice(0,60) : null;
        } else {
          extracted.treatment_date = null;
          evidence.treatment_date = null;
        }
      } else {
        // try to find a date in OCR as fallback
        const foundDate = firstMatch('(\\d{4}-\\d{2}-\\d{2}|\\d{2}[/-]\\d{2}[/-]\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,}\\s+\\d{4})');
        if (foundDate) {
          const parsed = parseISOStringToYYYYMMDD(foundDate);
          if (parsed) {
            extracted.treatment_date = parsed;
            evidence.treatment_date = foundDate.slice(0,60);
          }
        }
      }

      // Arrays: medicines / tests / procedures - look for common headers in OCR and parse lines under them
      const arrayExtract = (headerKeywords = []) => {
        const headerRegex = new RegExp(`(${headerKeywords.join('|')})[:\\s\\n]*([\\s\\S]{0,300})`, 'i');
        const m = headerRegex.exec(ocrText);
        if (!m) return [];
        const section = m[2];
        // split by newline, comma, bullet and take first 20 tokens
        const items = section.split(/[\n,••\u2022\-•]+/).map(s => s.trim()).filter(s => s && s.length > 2).slice(0,20);
        // remove lines that look like amounts, dates, or just fragments
        return items.filter(it => {
          // Skip if starts with amount/currency
          if (/^\(?₹?\d+/.test(it)) return false;
          // Skip common headers/footers
          if (/invoice|bill|total|gst|follow|advised|date|phone|address/i.test(it)) return false;
          // Skip single words or very short fragments
          if (it.length < 5 || it.split(/\s+/).length < 2) return false;
          return true;
        }).map(it => cleanItemText(it));
      };

      // medicines
      if (!extracted.medicines_prescribed || extracted.medicines_prescribed.length === 0) {
        const meds = arrayExtract(['Medicines', 'Drugs', 'Mfg', 'Rx', 'Prescription', 'Medications', 'Medicine']);
        if (meds.length > 0) {
          extracted.medicines_prescribed = meds;
          evidence.medicines_prescribed = meds.slice(0,3).join('; ');
        }
      }

      // tests
      if (!extracted.tests_ordered || extracted.tests_ordered.length === 0) {
        const tests = arrayExtract(['Investigations', 'Investigations Ordered', 'Tests', 'Lab Tests']);
        if (tests.length > 0) {
          extracted.tests_ordered = tests;
          evidence.tests_ordered = tests.slice(0,3).join('; ');
        }
      }

      // procedures
      if (!extracted.procedures_performed || extracted.procedures_performed.length === 0) {
        const procs = arrayExtract(['Procedure', 'Procedures', 'Surgery', 'Performed']);
        if (procs.length > 0) {
          extracted.procedures_performed = procs;
          evidence.procedures_performed = procs.slice(0,3).join('; ');
        }
      }

      // Patient name verification: ensure the patient_name appears in OCR, otherwise null
      if (extracted.patient_name) {
        const v = firstMatch(escapeForRegex(extracted.patient_name.split(/\s+/).slice(0,3).join('\\s+')));
        if (!v) {
          // model suggested a name but not present in OCR -> try to find it
          const p = firstMatch('(Patient Name[:\\s]*[A-Za-z .,-]{3,80}|Name[:\\s]*[A-Za-z .,-]{3,80})');
          if (p) {
            const nameMatch = p.split(/[:\n]+/).slice(1).join(' ').trim();
            extracted.patient_name = nameMatch || null;
            evidence.patient_name = p.slice(0,60);
          } else {
            extracted.patient_name = null;
            evidence.patient_name = null;
          }
        } else {
          evidence.patient_name = v.slice(0,60);
        }
      } else {
        // attempt to find "Patient Name: X" header
        const p = firstMatch('(Patient Name[:\\s]*[A-Za-z .,-]{3,80}|Name[:\\s]*[A-Za-z .,-]{3,80})');
        if (p) {
          const nameMatch = p.split(/[:\n]+/).slice(1).join(' ').trim();
          extracted.patient_name = nameMatch || null;
          evidence.patient_name = p.slice(0,60);
        }
      }

      // Patient age numeric verification
      if (extracted.patient_age !== null && extracted.patient_age !== undefined) {
        const ageSnippet = firstMatch('\\b(\\d{1,3})\\s*(years|yrs|yo|y/o|years old|M|F|Male|Female)\\b');
        if (ageSnippet) {
          const m = ageSnippet.match(/(\d{1,3})/);
          if (m) {
            const num = Number(m[1]);
            if (Math.abs(num - Number(extracted.patient_age)) > 2) {
              // mismatch -> use OCR-found age
              extracted.patient_age = num;
              evidence.patient_age = ageSnippet;
            } else {
              evidence.patient_age = ageSnippet;
            }
          }
        } else {
          // Try Age/Sex format like '35M'
          const ageSexMatch = firstMatch('Age[/:\\s]*(\\d{1,3})\\s*[MF]?');
          if (ageSexMatch) {
            const m = ageSexMatch.match(/(\d{1,3})/);
            if (m) {
              extracted.patient_age = Number(m[1]);
              evidence.patient_age = ageSexMatch;
            }
          } else {
            // cannot find numeric age in OCR -> nullify
            extracted.patient_age = null;
          }
        }
      } else {
        // Try to find age from OCR
        const ageSnippet = firstMatch('\\b(\\d{1,3})\\s*(years|yrs|yo|y/o|years old|M|F)\\b');
        if (ageSnippet) {
          const m = ageSnippet.match(/(\d{1,3})/);
          if (m) extracted.patient_age = Number(m[1]);
          evidence.patient_age = ageSnippet;
        } else {
          const ageSexMatch = firstMatch('Age[/:\\s]*(\\d{1,3})\\s*[MF]?');
          if (ageSexMatch) {
            const m = ageSexMatch.match(/(\d{1,3})/);
            if (m) {
              extracted.patient_age = Number(m[1]);
              evidence.patient_age = ageSexMatch;
            }
          }
        }
      }

      // Payment mode - verify substring
      if (extracted.payment_mode) {
        const pm = firstMatch(escapeForRegex(extracted.payment_mode));
        if (!pm) extracted.payment_mode = null;
        else evidence.payment_mode = pm;
      }

      // Final sanitization & types enforcement
      // numeric fields
      ['consultation_fee','diagnostic_fee','pharmacy_fee','other_fees','gst_amount','total_amount','patient_age'].forEach(field => {
        if (extracted[field] === null || extracted[field] === undefined) {
          extracted[field] = null;
        } else {
          const n = Number(extracted[field]);
          extracted[field] = Number.isFinite(n) && !isNaN(n) ? n : null;
        }
      });

      // arrays ensure strings
      ['medicines_prescribed','tests_ordered','procedures_performed'].forEach(k => {
        if (!Array.isArray(extracted[k])) extracted[k] = [];
        extracted[k] = extracted[k].map(i => (typeof i === 'string' ? i.trim() : String(i))).filter(Boolean);
      });

      // strings enforcement
      ['patient_name','treatment_date','doctor_name','doctor_registration','hospital_name','diagnosis','bill_number','payment_mode'].forEach(k=>{
        if (extracted[k] && typeof extracted[k] !== 'string') extracted[k] = String(extracted[k]);
      });

      // Attach evidence map
      extracted.evidence = { ...evidence };

      // Confidence calculation: start at model's implied coverage then discount for nulls/no evidence
      const totalFields = 17; // fields we count (excluding evidence)
      const presentFields = Object.keys(extracted).filter(k => k !== 'evidence' && extracted[k] !== null && extracted[k] !== undefined && 
        (!(Array.isArray(extracted[k])) || extracted[k].length > 0)
      ).length;

      // penalize CRITICAL fields that were model-provided but lacked evidence
      // Only penalize important fields, not optional ones
      const criticalFields = ['patient_name', 'total_amount', 'doctor_name', 'treatment_date', 'diagnosis'];
      let penalty = 0;
      for (const k of criticalFields) {
        const val = extracted[k];
        if (val !== null && val !== undefined) {
          // if no evidence supplied for critical field, moderate penalty
          if (!extracted.evidence || !extracted.evidence[k]) penalty += 1;
        }
      }

      const baseConfidence = Math.min(presentFields / totalFields, 1.0);
      // Reduced penalty from 12% to 5% per missing critical field
      const confidence = Math.max(0.3, Math.round(((baseConfidence - (penalty * 0.05)) * 100) ) / 100);

      // Minimal fraudAnalysis stub (you can replace this with a proper fraud model)
      const fraudAnalysis = {
        fraud_detected: false,
        risk_level: 'low',
        confidence: 0.9,
        flags: [],
        recommendation: 'APPROVE',
      };

      return {
        data: extracted,
        confidence,
        fraudAnalysis,
      };

    } catch (err) {
      console.error('AI extraction hardened error:', err);
      return {
        data: {
          patient_name: null, patient_age: null, treatment_date: null,
          doctor_name: null, doctor_registration: null, hospital_name: null,
          diagnosis: null, medicines_prescribed: [], tests_ordered: [],
          procedures_performed: [], consultation_fee: null, diagnostic_fee: null,
          pharmacy_fee: null, other_fees: null, total_amount: null,
          bill_number: null, payment_mode: null, evidence: {}
        },
        confidence: 0.05,
        fraudAnalysis: { fraud_detected: false, risk_level: 'unknown', confidence: 0.2, flags: ['AI_FAILURE'], recommendation: 'REVIEW' }
      };
    }
  }
}

/* ---------- Helper functions ---------- */

function escapeForRegex(s) {
  if (!s) return s;
  return String(s).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
}

function parseISOStringToYYYYMMDD(s) {
  if (!s) return null;
  // Try direct ISO parse
  try {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  } catch {}
  // Try common patterns like DD/MM/YYYY or DD-MM-YYYY
  const m1 = s.match(/(\d{2})[\/-](\d{2})[\/-](\d{4})/);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  const m2 = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return null;
}

function cleanItemText(s) {
  return s.replace(/^[\-\•\*\.\s]+/, '').replace(/\s{2,}/g, ' ').trim();
}

function parseISODate(str) {
  // wrapper used in code (date-fns import alias)
  return new Date(str);
}

export default new AIService();
