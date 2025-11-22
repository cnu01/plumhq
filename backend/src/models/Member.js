import mongoose from 'mongoose';

const memberSchema = new mongoose.Schema({
  member_id: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
  },
  phone: {
    type: String,
    required: true,
  },
  date_of_birth: {
    type: Date,
    required: true,
  },
  policy_id: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: 'Policy',
  },
  policy_start_date: {
    type: Date,
    required: true,
  },
  policy_end_date: {
    type: Date,
    required: true,
  },
  join_date: {
    type: Date,
    required: true,
  },
  expiry_date: {
    type: Date,
    required: true,
  },
  pre_existing_conditions: [{
    type: String,
  }],
  ytd_claims: {
    total: {
      type: Number,
      default: 0,
    },
    by_category: {
      consultation: { type: Number, default: 0 },
      diagnostic: { type: Number, default: 0 },
      pharmacy: { type: Number, default: 0 },
      dental: { type: Number, default: 0 },
      vision: { type: Number, default: 0 },
      alternative_medicine: { type: Number, default: 0 },
    },
  },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
});

// Virtual populate for policy
memberSchema.virtual('policy', {
  ref: 'Policy',
  localField: 'policy_id',
  foreignField: '_id', // Link to Policy primary key
  justOne: true,
});

// Methods
memberSchema.methods.isPolicyActive = function(treatmentDate) {
  const date = new Date(treatmentDate);
  return date >= this.policy_start_date && date <= this.policy_end_date;
};

memberSchema.methods.calculateAge = function(atDate = new Date()) {
  const date = new Date(atDate);
  const birthDate = new Date(this.date_of_birth);
  let age = date.getFullYear() - birthDate.getFullYear();
  const monthDiff = date.getMonth() - birthDate.getMonth();
  
  if (monthDiff < 0 || (monthDiff === 0 && date.getDate() < birthDate.getDate())) {
    age--;
  }
  
  return age;
};

export default mongoose.model('Member', memberSchema);
