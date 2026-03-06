const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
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
  punchIn: {
    time: {
      type: Date,
      required: true
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true
      }
    },
    address: {
      type: String,
      maxlength: [200, 'Address cannot exceed 200 characters']
    },
    selfie: {
      type: String, // URL to selfie image
      required: true
    },
    deviceInfo: {
      platform: String,
      model: String,
      osVersion: String
    },
    isValidLocation: {
      type: Boolean,
      default: true
    },
    distance: {
      type: Number, // distance from office in meters
      default: 0
    }
  },
  punchOut: {
    time: {
      type: Date
    },
    location: {
      type: {
        type: String,
        enum: ['Point']
      },
      coordinates: {
        type: [Number] // [longitude, latitude]
      }
    },
    address: {
      type: String,
      maxlength: [200, 'Address cannot exceed 200 characters']
    },
    selfie: {
      type: String // URL to selfie image
    },
    deviceInfo: {
      platform: String,
      model: String,
      osVersion: String
    },
    isValidLocation: {
      type: Boolean,
      default: true
    },
    distance: {
      type: Number, // distance from office in meters
      default: 0
    }
  },
  totalHours: {
    type: Number,
    default: 0
  },
  breakTime: {
    type: Number, // in minutes
    default: 0
  },
  workingHours: {
    type: Number,
    default: 0
  },
  overtimeHours: {
    type: Number,
    default: 0
  },
  status: {
    type: String,
    enum: ['present', 'absent', 'half_day', 'late', 'on_leave'],
    default: 'present'
  },
  remarks: {
    type: String,
    maxlength: [300, 'Remarks cannot exceed 300 characters']
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  isApproved: {
    type: Boolean,
    default: false
  },
  // Shift information
  shift: {
    startTime: {
      type: String, // format: "09:00"
      default: "09:00"
    },
    endTime: {
      type: String, // format: "18:00"
      default: "18:00"
    },
    totalHours: {
      type: Number,
      default: 9
    }
  },
  leaves: [{
    type: {
      type: String,
      enum: ['sick', 'casual', 'earned', 'emergency'],
      required: true
    },
    duration: {
      type: String,
      enum: ['full_day', 'half_day'],
      default: 'full_day'
    },
    reason: {
      type: String,
      maxlength: [200, 'Reason cannot exceed 200 characters']
    },
    appliedAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Compound index for unique attendance per user per day
attendanceSchema.index({ userId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: 1 });
attendanceSchema.index({ userId: 1, createdAt: -1 });

// Geospatial index for location-based queries
attendanceSchema.index({ 'punchIn.location': '2dsphere' });
attendanceSchema.index({ 'punchOut.location': '2dsphere' });

// Virtual for formatted total hours
attendanceSchema.virtual('formattedTotalHours').get(function() {
  if (!this.totalHours) return '0:00';
  const hours = Math.floor(this.totalHours);
  const minutes = Math.round((this.totalHours - hours) * 60);
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
});

// Virtual for attendance status based on timing
attendanceSchema.virtual('attendanceStatus').get(function() {
  if (!this.punchIn || !this.punchIn.time) return 'absent';
  
  const punchInTime = new Date(this.punchIn.time);
  const shiftStartTime = new Date(punchInTime);
  const [hours, minutes] = this.shift.startTime.split(':').map(Number);
  shiftStartTime.setHours(hours, minutes, 0, 0);
  
  // Grace period of 15 minutes
  const graceTime = new Date(shiftStartTime.getTime() + 15 * 60 * 1000);
  
  if (punchInTime > graceTime) {
    return 'late';
  }
  
  if (this.totalHours < (this.shift.totalHours * 0.5)) {
    return 'half_day';
  }
  
  return 'present';
});

// Pre-save middleware to calculate working hours
attendanceSchema.pre('save', function(next) {
  if (this.punchIn && this.punchIn.time && this.punchOut && this.punchOut.time) {
    const punchInTime = new Date(this.punchIn.time);
    const punchOutTime = new Date(this.punchOut.time);
    
    // Calculate total hours
    const diffInMs = punchOutTime - punchInTime;
    this.totalHours = diffInMs / (1000 * 60 * 60); // Convert to hours
    
    // Calculate working hours (excluding break time)
    this.workingHours = this.totalHours - (this.breakTime / 60);
    
    // Calculate overtime (if working hours exceed shift hours)
    if (this.workingHours > this.shift.totalHours) {
      this.overtimeHours = this.workingHours - this.shift.totalHours;
    }
    
    // Set status based on working hours
    this.status = this.attendanceStatus;
  }
  
  next();
});

// Static method to get attendance by date range
attendanceSchema.statics.getAttendanceByRange = function(userId, startDate, endDate) {
  return this.find({
    userId: userId,
    date: {
      $gte: startDate,
      $lte: endDate
    }
  }).sort({ date: -1 });
};

// Static method to calculate attendance statistics
attendanceSchema.statics.getAttendanceStats = function(userId, startDate, endDate) {
  return this.aggregate([
    {
      $match: {
        userId: mongoose.Types.ObjectId(userId),
        date: {
          $gte: startDate,
          $lte: endDate
        }
      }
    },
    {
      $group: {
        _id: null,
        totalDays: { $sum: 1 },
        presentDays: {
          $sum: {
            $cond: [{ $eq: ['$status', 'present'] }, 1, 0]
          }
        },
        lateDays: {
          $sum: {
            $cond: [{ $eq: ['$status', 'late'] }, 1, 0]
          }
        },
        halfDays: {
          $sum: {
            $cond: [{ $eq: ['$status', 'half_day'] }, 1, 0]
          }
        },
        totalWorkingHours: { $sum: '$workingHours' },
        totalOvertimeHours: { $sum: '$overtimeHours' }
      }
    }
  ]);
};

// Method to check if location is within office radius
attendanceSchema.methods.isValidOfficeLocation = function(location, officeLocation, radius = 100) {
  const R = 6371e3; // Earth radius in meters
  const φ1 = officeLocation.latitude * Math.PI/180;
  const φ2 = location.latitude * Math.PI/180;
  const Δφ = (location.latitude - officeLocation.latitude) * Math.PI/180;
  const Δλ = (location.longitude - officeLocation.longitude) * Math.PI/180;

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

  const distance = R * c; // Distance in meters
  
  return distance <= radius;
};

module.exports = mongoose.model('Attendance', attendanceSchema);