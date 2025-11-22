import Member from '../models/Member.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Get all members (for dropdown in frontend)
 */
export const getAllMembers = async (req, res, next) => {
  try {
    const members = await Member.find()
      .select('member_id name email phone policy_id policy_start_date policy_end_date')
      .sort({ name: 1 });

    res.status(200).json({
      success: true,
      count: members.length,
      data: members,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get member by ID
 */
export const getMemberById = async (req, res, next) => {
  try {
    const { memberId } = req.params;

    const member = await Member.findOne({ member_id: memberId });

    if (!member) {
      throw new ApiError(404, 'Member not found');
    }

    res.status(200).json({
      success: true,
      data: member,
    });
  } catch (error) {
    next(error);
  }
};
