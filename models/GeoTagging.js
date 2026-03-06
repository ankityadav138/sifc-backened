const mongoose = require('mongoose');

const geoTaggingSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  clientName: {
    type: String,
    required: [true, 'Client name is required'],
    trim: true,
    maxlength: [100, 'Client name cannot exceed 100 characters']
  },
  visitDate: {
    type: Date,
    required: true,
    default: Date.now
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
    required: [true, 'Address is required'],
    maxlength: [300, 'Address cannot exceed 300 characters']
  },
  photos: [{
    url: {
      type: String,
      required: true
    },
    type: {
      type: String,
      enum: ['selfie', 'site', 'meeting', 'document'],
      required: true
    },
    caption: {
      type: String,
      maxlength: [100, 'Caption cannot exceed 100 characters']
    },
    takenAt: {
      type: Date,
      default: Date.now
    }
  }],
  meetingStatus: {
    type: String,
    required: [true, 'Meeting status is required'],
    enum: {
      values: ['scheduled', 'completed', 'cancelled', 'rescheduled', 'no_show'],
      message: '{VALUE} is not a valid meeting status'
    }
  },
  meetingType: {
    type: String,
    enum: ['initial', 'follow_up', 'demo', 'negotiation', 'closing', 'support'],
    default: 'follow_up'
  },
  remarks: {
    type: String,
    required: [true, 'Remarks are required'],
    maxlength: [500, 'Remarks cannot exceed 500 characters']
  },
  nextAction: {
    action: {
      type: String,
      maxlength: [200, 'Next action cannot exceed 200 characters']
    },
    scheduledDate: {
      type: Date
    },
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium'
    }
  },
  outcome: {
    type: String,
    enum: ['positive', 'negative', 'neutral', 'needs_followup'],
    default: 'neutral'
  },
  // Client details
  clientDetails: {
    contactPerson: {
      type: String,
      maxlength: [100, 'Contact person name cannot exceed 100 characters']
    },
    designation: {
      type: String,
      maxlength: [100, 'Designation cannot exceed 100 characters']
    },
    phoneNumber: {
      type: String,
      match: [/^[0-9+\-\s()]{7,15}$/, 'Please enter a valid phone number']
    },
    email: {
      type: String,
      match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
    },
    companySize: {
      type: String,
      enum: ['startup', 'small', 'medium', 'large', 'enterprise']
    },
    industry: {
      type: String,
      maxlength: [100, 'Industry cannot exceed 100 characters']
    }
  },
  // Technical details
  technicalInfo: {
    accuracy: {
      type: Number, // GPS accuracy in meters
      default: 0
    },
    deviceInfo: {
      platform: String,
      model: String,
      osVersion: String
    },
    networkType: {
      type: String,
      enum: ['wifi', '4g', '3g', '2g', 'offline']
    },
    batteryLevel: {
      type: Number,
      min: 0,
      max: 100
    }
  },
  // Validation and security
  isValidLocation: {
    type: Boolean,
    default: true
  },
  isPhotoAuthentic: {
    type: Boolean,
    default: true
  },
  verificationScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 100
  },
  // Approval workflow
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'flagged'],
    default: 'pending'
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: {
    type: Date
  },
  reviewComments: {
    type: String,
    maxlength: [300, 'Review comments cannot exceed 300 characters']
  },
  // Activity tracking
  duration: {
    type: Number, // Visit duration in minutes
    min: 0
  },
  travelDistance: {
    type: Number, // Distance traveled in kilometers
    min: 0
  },
  travelTime: {
    type: Number, // Travel time in minutes
    min: 0
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Geospatial index for location-based queries
geoTaggingSchema.index({ location: '2dsphere' });
geoTaggingSchema.index({ userId: 1, visitDate: -1 });
geoTaggingSchema.index({ clientName: 'text', 'clientDetails.contactPerson': 'text' });
geoTaggingSchema.index({ meetingStatus: 1, status: 1 });

// Virtual for formatted coordinates
geoTaggingSchema.virtual('coordinates').get(function() {
  if (this.location && this.location.coordinates) {
    return {
      latitude: this.location.coordinates[1],
      longitude: this.location.coordinates[0]
    };
  }
  return null;
});

// Virtual for visit summary
geoTaggingSchema.virtual('visitSummary').get(function() {
  return {
    client: this.clientName,
    status: this.meetingStatus,
    outcome: this.outcome,
    date: this.visitDate,
    location: this.address
  };
});

// Pre-save middleware for validation and calculations
geoTaggingSchema.pre('save', function(next) {
  // Calculate verification score based on various factors
  let score = 100;
  
  // Reduce score if location accuracy is poor
  if (this.technicalInfo.accuracy > 50) {
    score -= 20;
  } else if (this.technicalInfo.accuracy > 20) {
    score -= 10;
  }
  
  // Reduce score if no photos
  if (!this.photos || this.photos.length === 0) {
    score -= 30;
  }
  
  // Reduce score if remarks are too short
  if (this.remarks && this.remarks.length < 10) {
    score -= 15;
  }
  
  this.verificationScore = Math.max(0, score);
  
  // Auto-flag if verification score is too low
  if (this.verificationScore < 50) {
    this.status = 'flagged';
  }
  
  next();
});

// Static method to get visits by location radius
geoTaggingSchema.statics.getVisitsByRadius = function(centerLat, centerLng, radiusKm = 10) {
  return this.find({
    location: {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [centerLng, centerLat]
        },
        $maxDistance: radiusKm * 1000 // Convert km to meters
      }
    }
  });
};

// Static method to get user visit statistics
geoTaggingSchema.statics.getUserVisitStats = function(userId, startDate, endDate) {
  return this.aggregate([
    {
      $match: {
        userId: mongoose.Types.ObjectId(userId),
        visitDate: {
          $gte: startDate,
          $lte: endDate
        }
      }
    },
    {
      $group: {
        _id: null,
        totalVisits: { $sum: 1 },
        completedMeetings: {
          $sum: {
            $cond: [{ $eq: ['$meetingStatus', 'completed'] }, 1, 0]
          }
        },
        cancelledMeetings: {
          $sum: {
            $cond: [{ $eq: ['$meetingStatus', 'cancelled'] }, 1, 0]
          }
        },
        positiveOutcomes: {
          $sum: {
            $cond: [{ $eq: ['$outcome', 'positive'] }, 1, 0]
          }
        },
        totalDuration: { $sum: '$duration' },
        totalDistance: { $sum: '$travelDistance' },
        averageVerificationScore: { $avg: '$verificationScore' }
      }
    }
  ]);
};

// Method to check if visit is within acceptable time range
geoTaggingSchema.methods.isValidVisitTime = function() {
  const visitTime = new Date(this.visitDate);
  const now = new Date();
  
  // Allow visits from up to 1 hour in the future (for clock differences)
  const maxFutureTime = new Date(now.getTime() + 60 * 60 * 1000);
  
  // Allow visits from up to 24 hours in the past
  const minPastTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  
  return visitTime >= minPastTime && visitTime <= maxFutureTime;
};

// Method to calculate distance from previous visit
geoTaggingSchema.methods.calculateTravelDistance = async function(previousVisit) {
  if (!previousVisit || !previousVisit.location) return 0;
  
  // Haversine formula for calculating distance
  const R = 6371; // Earth radius in km
  const lat1 = previousVisit.location.coordinates[1];
  const lon1 = previousVisit.location.coordinates[0];
  const lat2 = this.location.coordinates[1];
  const lon2 = this.location.coordinates[0];
  
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  
  return R * c; // Distance in km
};

module.exports = mongoose.model('GeoTagging', geoTaggingSchema);