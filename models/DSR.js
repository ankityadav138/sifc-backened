const mongoose = require('mongoose');

const dsrSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  date: {
    type: Date,
    required: true,
    default: function() {
      const today = new Date();
      return new Date(today.getFullYear(), today.getMonth(), today.getDate());
    }
  },
  totalCalls: {
    type: Number,
    default: 0,
    min: 0
  },
  totalFollowups: {
    type: Number,
    default: 0,
    min: 0
  },
  notAnswered: {
    type: Number,
    default: 0,
    min: 0
  },
  converted: {
    type: Number,
    default: 0,
    min: 0
  },
  // For HR users
  interviewsScheduled: {
    type: Number,
    default: 0,
    min: 0
  },
  interviewsConducted: {
    type: Number,
    default: 0,
    min: 0
  },
  joinings: {
    type: Number,
    default: 0,
    min: 0
  },
  finalRemarks: {
    type: String,
    maxlength: [500, 'Final remarks cannot exceed 500 characters']
  },
  managerRemarks: {
    type: String,
    maxlength: [500, 'Manager remarks cannot exceed 500 characters']
  },
  isSubmitted: {
    type: Boolean,
    default: false
  },
  submittedAt: {
    type: Date
  },
  isLocked: {
    type: Boolean,
    default: false
  },
  isFlagged: {
    type: Boolean,
    default: false
  },
  flaggedReason: {
    type: String,
    maxlength: [200, 'Flagged reason cannot exceed 200 characters']
  },
  flaggedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  callLogs: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CallLog'
  }],
  performance: {
    conversionRate: {
      type: Number,
      default: 0
    },
    followupRate: {
      type: Number,
      default: 0
    },
    answerRate: {
      type: Number,
      default: 0
    }
  },
  targets: {
    dailyCallTarget: {
      type: Number,
      default: 50
    },
    dailyConversionTarget: {
      type: Number,
      default: 5
    }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Compound index for unique DSR per user per day
dsrSchema.index({ userId: 1, date: 1 }, { unique: true });
dsrSchema.index({ date: 1, isSubmitted: 1 });
dsrSchema.index({ userId: 1, createdAt: -1 });

// Virtual for conversion rate
dsrSchema.virtual('conversionRate').get(function() {
  if (this.totalCalls === 0) return 0;
  return ((this.converted / this.totalCalls) * 100).toFixed(2);
});

// Virtual for answer rate
dsrSchema.virtual('answerRate').get(function() {
  if (this.totalCalls === 0) return 0;
  return (((this.totalCalls - this.notAnswered) / this.totalCalls) * 100).toFixed(2);
});

// Pre-save middleware to calculate performance metrics
dsrSchema.pre('save', function(next) {
  if (this.totalCalls > 0) {
    this.performance.conversionRate = ((this.converted / this.totalCalls) * 100);
    this.performance.followupRate = ((this.totalFollowups / this.totalCalls) * 100);
    this.performance.answerRate = (((this.totalCalls - this.notAnswered) / this.totalCalls) * 100);
  }
  
  if (this.isSubmitted && !this.submittedAt) {
    this.submittedAt = new Date();
    this.isLocked = true;
  }
  
  next();
});

// Static method to get DSR by user and date
dsrSchema.statics.findByUserAndDate = function(userId, date) {
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);
  
  return this.findOne({
    userId: userId,
    date: {
      $gte: startOfDay,
      $lte: endOfDay
    }
  });
};

// Method to check if DSR can be edited
dsrSchema.methods.canEdit = function() {
  return !this.isLocked && !this.isSubmitted;
};

module.exports = mongoose.model('DSR', dsrSchema);