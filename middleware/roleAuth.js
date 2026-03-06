// Role-based authorization middleware
const roleAuth = (roles = []) => {
  return (req, res, next) => {
    // roles param can be a single role string (e.g. 'admin') or an array of roles (e.g. ['admin', 'manager'])
    if (typeof roles === 'string') {
      roles = [roles];
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No user information found.'
      });
    }

    if (roles.length && !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Insufficient permissions.',
        requiredRoles: roles,
        userRole: req.user.role
      });
    }

    next();
  };
};

module.exports = roleAuth;