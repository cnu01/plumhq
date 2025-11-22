import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';
import Member from '../src/models/Member.js';
import Claim from '../src/models/Claim.js';

// ES Module equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '..', '.env') });

// MongoDB connection
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✓ MongoDB connected successfully');
  } catch (error) {
    console.error('✗ MongoDB connection error:', error);
    process.exit(1);
  }
};

// Load test cases
const loadTestCases = () => {
  const testCasesPath = join(__dirname, '..', '..', 'docs', 'test_cases_comprehensive.json');
  const data = readFileSync(testCasesPath, 'utf-8');
  return JSON.parse(data);
};

// Helper function to parse date string
const parseDate = (dateString) => {
  if (!dateString) return null;
  return new Date(dateString);
};

// Helper function to calculate policy dates
const calculatePolicyDates = (memberData) => {
  const policyStartDate = memberData.policy_start_date 
    ? parseDate(memberData.policy_start_date) 
    : new Date('2024-01-01');
  
  const policyEndDate = memberData.policy_end_date 
    ? parseDate(memberData.policy_end_date) 
    : new Date('2025-12-31');
  
  const joinDate = memberData.join_date 
    ? parseDate(memberData.join_date) 
    : policyStartDate;
  
  const expiryDate = policyEndDate;
  
  return { policyStartDate, policyEndDate, joinDate, expiryDate };
};

// Seed prior claims for members who need claim history
const seedPriorClaims = async (memberObjectId, memberEmployeeId, priorClaimData) => {
  if (!priorClaimData) return;
  
  const priorClaim = new Claim({
    claim_id: `CLM_PRIOR_${memberEmployeeId}_${Date.now()}`,
    member_id: memberObjectId,
    member_employee_id: memberEmployeeId,
    policy_id: new mongoose.Types.ObjectId('6920043e6d304b457902e705'),
    
    document: {
      original_name: 'prior_claim_document.pdf',
      file_type: 'application/pdf',
      file_size: 12345,
      storage_path: '/dummy/path',
      public_url: 'https://dummy.url/doc.pdf'
    },
    
    ocr_text: 'Prior claim document text',
    
    extracted_data: {
      patient_name: 'Patient Name',
      patient_age: 35,
      treatment_date: parseDate(priorClaimData.treatment_date),
      diagnosis: priorClaimData.diagnosis,
      claim_amount: priorClaimData.claimed_amount
    },
    
    claim_category: 'consultation',
    extraction_confidence: 0.85,
    
    decision: 'APPROVED',
    claimed_amount: priorClaimData.claimed_amount,
    approved_amount: priorClaimData.claimed_amount,
    
    status: 'COMPLETED',
    processing_time_ms: 5000,
    created_at: parseDate(priorClaimData.treatment_date)
  });
  
  await priorClaim.save();
  console.log(`  ✓ Created prior claim for ${memberEmployeeId}`);
};

// Main seeding function
const seedTestMembers = async () => {
  try {
    console.log('=' .repeat(80));
    console.log('Test Members Seeding Script');
    console.log('=' .repeat(80));
    console.log();
    
    // Connect to database
    await connectDB();
    
    // Load test cases
    console.log('Loading test cases...');
    const testData = loadTestCases();
    const testCases = testData.test_cases;
    console.log(`✓ Loaded ${testCases.length} test cases`);
    console.log();
    
    // Drop all existing members and claims
    console.log('Dropping existing members and claims...');
    const deletedMembers = await Member.deleteMany({});
    const deletedClaims = await Claim.deleteMany({});
    console.log(`✓ Deleted ${deletedMembers.deletedCount} members`);
    console.log(`✓ Deleted ${deletedClaims.deletedCount} claims`);
    console.log();
    
    // Create members for each test case
    console.log('Creating test members...');
    let createdCount = 0;
    let skippedCount = 0;
    
    const policyId = new mongoose.Types.ObjectId('6920043e6d304b457902e705');
    
    for (const testCase of testCases) {
      const testId = testCase.id;
      const memberData = testCase.member;
      
      // Skip if member should not be seeded (e.g., TC029 - non-existent member test)
      if (memberData.skip_seeding) {
        console.log(`${testId}: Skipping (member should not exist)`);
        skippedCount++;
        continue;
      }
      
      console.log(`${testId}: Creating member ${memberData.member_id}...`);
      
      try {
        // Calculate policy dates
        const { policyStartDate, policyEndDate, joinDate, expiryDate } = calculatePolicyDates(memberData);
        
        // Create member document
        const member = new Member({
          member_id: memberData.member_id,
          name: memberData.name,
          email: `${memberData.member_id.toLowerCase()}@test.plum`,
          phone: `91${Math.floor(Math.random() * 10000000000).toString().padStart(10, '0')}`,
          date_of_birth: parseDate(memberData.date_of_birth),
          
          policy_id: policyId,
          policy_start_date: policyStartDate,
          policy_end_date: policyEndDate,
          join_date: joinDate,
          expiry_date: expiryDate,
          
          pre_existing_conditions: memberData.pre_existing_conditions || [],
          
          ytd_claims: {
            total: memberData.ytd_claims?.total || 0,
            by_category: {
              consultation: memberData.ytd_claims?.by_category?.consultation || 0,
              diagnostic: memberData.ytd_claims?.by_category?.diagnostic || 0,
              pharmacy: memberData.ytd_claims?.by_category?.pharmacy || 0,
              dental: memberData.ytd_claims?.by_category?.dental || 0,
              vision: memberData.ytd_claims?.by_category?.vision || 0,
              alternative_medicine: memberData.ytd_claims?.by_category?.alternative_medicine || 0
            }
          }
        });
        
        await member.save();
        console.log(`  ✓ Created member: ${memberData.name} (${memberData.member_id})`);
        
        // Seed prior claims if needed (for duplicate claim test TC028)
        if (memberData.previous_claim) {
          await seedPriorClaims(member._id, memberData.member_id, memberData.previous_claim);
        }
        
        // For TC035 (fraud - too many claims), create multiple prior claims
        if (memberData.claims_this_month && memberData.claims_this_month >= 5) {
          console.log(`  ⚠ Creating ${memberData.claims_this_month} prior claims for fraud detection test...`);
          
          for (let i = 0; i < memberData.claims_this_month; i++) {
            const daysAgo = i + 1;
            const claimDate = new Date();
            claimDate.setDate(claimDate.getDate() - daysAgo);
            
            await seedPriorClaims(member._id, memberData.member_id, {
              treatment_date: claimDate.toISOString(),
              diagnosis: `Previous claim ${i + 1}`,
              claimed_amount: 800
            });
          }
        }
        
        createdCount++;
      } catch (error) {
        console.error(`  ✗ Error creating member ${memberData.member_id}:`, error.message);
      }
    }
    
    console.log();
    console.log('=' .repeat(80));
    console.log('SEEDING SUMMARY');
    console.log('=' .repeat(80));
    console.log(`Total test cases: ${testCases.length}`);
    console.log(`Members created: ${createdCount}`);
    console.log(`Skipped: ${skippedCount}`);
    console.log();
    console.log('✓ Test member seeding complete!');
    console.log();
    
    // Disconnect
    await mongoose.disconnect();
    console.log('✓ Database connection closed');
    
  } catch (error) {
    console.error('Seeding error:', error);
    process.exit(1);
  }
};

// Run the seeding
seedTestMembers();
