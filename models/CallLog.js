const mongoose = require('mongoose');

const callLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  leadId: {
    type: String,
    required: [true, 'Lead ID is required'],
    trim: true,
    maxlength: [50, 'Lead ID cannot exceed 50 characters']
  },
  leadName: {
    type: String,
    trim: true,
    maxlength: [100, 'Lead name cannot exceed 100 characters']
  },
  phoneNumber: {
    type: String,
    match: [/^[0-9+\-\s()]{7,15}$/, 'Please enter a valid phone number']
  },
  callStatus: {
    type: String,
    required: [true, 'Call status is required'],
    enum: {
      values: ['answered', 'not_answered', 'follow_up', 'converted', 'interview_scheduled', 'interview_conducted', 'joined'],
      message: '{VALUE} is not a valid call status'
    }
  },
  followupDate: {
    type: Date,
    required: function() {
      return this.callStatus === 'follow_up';
    }
  },
  comment: {
    type: String,
    required: [true, 'Comment is mandatory'],
    maxlength: [500, 'Comment cannot exceed 500 characters']
  },
  callDate: {
    type: Date,
    required: true,
    default: Date.now
  },
  callDuration: {
    type: Number, // in seconds
    min: 0,
    default: 0
  },
  recording: {
    type: String, // URL to call recording if available
    default: null
  },
  outcome: {
    type: String,
    maxlength: [200, 'Outcome cannot exceed 200 characters']
  },
  nextAction: {
    type: String,
    maxlength: [200, 'Next action cannot exceed 200 characters']
  },
  priority: {
    type: String,
    enum: ['high', 'medium', 'low'],
    default: 'medium'
  },
  // For HR module
  candidateDetails: {
    experience: {
      type: String,
      maxlength: [100, 'Experience cannot exceed 100 characters']
    },
    skills: [{
      type: String,
      maxlength: [50, 'Skill cannot exceed 50 characters']
    }],
    expectedSalary: {
      type: Number,
      min: 0
    },
    currentCompany: {
      type: String,
      maxlength: [100, 'Company name cannot exceed 100 characters']
    }
  },
  dsrId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'DSR'
  },
  isFollowupCompleted: {
    type: Boolean,
    default: false
  },
  tags: [{
    type: String,
    maxlength: [30, 'Tag cannot exceed 30 characters']
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for better query performance
callLogSchema.index({ userId: 1, callDate: -1 });
callLogSchema.index({ leadId: 1 });
callLogSchema.index({ callStatus: 1 });
callLogSchema.index({ followupDate: 1, isFollowupCompleted: 1 });
callLogSchema.index({ userId: 1, createdAt: -1 });

// Virtual for formatted call duration
callLogSchema.virtual('formattedDuration').get(function() {
  if (!this.callDuration) return '0:00';
  const minutes = Math.floor(this.callDuration / 60);
  const seconds = this.callDuration % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
});

// Pre-save middleware
callLogSchema.pre('save', function(next) {
  // Set followup completion based on status
  if (this.callStatus === 'follow_up' && this.followupDate) {
    this.isFollowupCompleted = false;
  } else if (this.callStatus !== 'follow_up') {
    this.isFollowupCompleted = true;
  }
  
  next();
});

// Static method to get pending followups
callLogSchema.statics.getPendingFollowups = function(userId, date) {
  return this.find({
    userId: userId,
    callStatus: 'follow_up',
    followupDate: {
      $lte: date || new Date()
    },
    isFollowupCompleted: false
  }).sort({ followupDate: 1 });
};

// Static method to get call statistics
callLogSchema.statics.getCallStats = function(userId, startDate, endDate) {
  return this.aggregate([
    {
      $match: {
        userId: mongoose.Types.ObjectId(userId),
        callDate: {
          $gte: startDate,
          $lte: endDate
        }
      }
    },
    {
      $group: {
        _id: null,
        totalCalls: { $sum: 1 },
        answered: {
          $sum: {
            $cond: [{ $eq: ['$callStatus', 'answered'] }, 1, 0]
          }
        },
        notAnswered: {
          $sum: {
            $cond: [{ $eq: ['$callStatus', 'not_answered'] }, 1, 0]
          }
        },
        followups: {
          $sum: {
            $cond: [{ $eq: ['$callStatus', 'follow_up'] }, 1, 0]
          }
        },
        converted: {
          $sum: {
            $cond: [{ $eq: ['$callStatus', 'converted'] }, 1, 0]
          }
        },
        totalDuration: { $sum: '$callDuration' }
      }
    }
  ]);
};

module.exports = mongoose.model('CallLog', callLogSchema);