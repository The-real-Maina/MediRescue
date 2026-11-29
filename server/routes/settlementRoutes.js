const express = require('express');
const router = express.Router();

const controller = require('../controllers/settlementController');
const { authenticate, authorize } = require('../middleware/auth');

router.post('/run', controller.runSettlement);
router.post(
  '/run-now',
  authenticate,
  authorize('super_admin'),
  controller.runSettlementNow
);
router.get(
  '/my-hospital',
  authenticate,
  authorize('hospital_admin'),
  controller.getMyHospitalSettlements
);
router.get(
  '/',
  authenticate,
  authorize('super_admin'),
  controller.getSettlements
);
router.patch(
  '/:id/paid',
  authenticate,
  authorize('super_admin'),
  controller.markSettlementPaid
);

module.exports = router;
