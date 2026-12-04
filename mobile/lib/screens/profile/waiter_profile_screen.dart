import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../core/constants/api_constants.dart';
import '../../core/constants/app_colors.dart';
import '../../core/network/api_client.dart';
import '../../core/utils/device_image_picker.dart';
import '../../core/utils/guest_guard.dart';
import '../../widgets/user_avatar_widget.dart';
import '../auth/login_screen.dart';
import '../settings/waiter_settings_screen.dart';
import 'request_account_deletion_screen.dart';

class WaiterProfileScreen extends StatefulWidget {
  const WaiterProfileScreen({super.key});

  @override
  State<WaiterProfileScreen> createState() => _WaiterProfileScreenState();
}

class _WaiterProfileScreenState extends State<WaiterProfileScreen> {
  String? _deletionStatus;

  @override
  void initState() {
    super.initState();
    _loadDeletionStatus();
    Future.microtask(() {
      if (!mounted) return;
      final authProvider = Provider.of<AuthProvider>(context, listen: false);
      if (!authProvider.isGuestMode) {
        authProvider.fetchAttendanceStatus();
      }
    });
  }

  Future<void> _loadDeletionStatus() async {
    final authProvider = Provider.of<AuthProvider>(context, listen: false);
    if (authProvider.isGuestMode) return;
    try {
      final res = await ApiClient.get(ApiConstants.accountDeletionMyStatus);
      if (res is Map && res['status'] != null && mounted) {
        setState(() => _deletionStatus = res['status'].toString());
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final authProvider = Provider.of<AuthProvider>(context);
    final user = authProvider.user;
    final isGuest = authProvider.isGuestMode;

    final phone = user?.phone ?? '';
    final empId = user?.empId ?? '';
    final userId = user?.id ?? '';
    final branch = user?.branch ?? '';
    final dept = user?.department ?? '';
    final shift = user?.scheduledShift ?? '';
    final isCheckedIn = user?.isCheckedIn ?? true;
    final status = user?.status ?? '';
    final assigned = user?.assignedTables ?? [];

    final nameStr = isGuest ? 'Guest Mode User' : (user?.name ?? 'Waiter Staff');
    final emailStr = isGuest ? 'guest@flavorakitchen.com' : (user?.email ?? 'No email');
    final phoneStr = isGuest ? 'Guest Session (Read-Only)' : (phone.isNotEmpty ? phone : 'Not Specified');
    final empIdStr = isGuest ? 'GUEST-MODE' : (empId.isNotEmpty ? empId : (userId.length >= 4 ? 'RMSW-${userId.substring(userId.length - 4).toUpperCase()}' : 'RMSW-01'));
    final roleStr = isGuest ? 'GUEST MODE' : (user?.role.toUpperCase() ?? 'WAITER');
    final branchStr = branch.isNotEmpty ? branch : 'Main Branch';
    final deptStr = dept.isNotEmpty ? dept : 'Floor Operations';
    final shiftStr = shift.isNotEmpty ? shift : 'General Shift';
    final statusStr = isGuest ? 'Limited Access' : (status.isNotEmpty ? status : 'Active');
    final attendanceColor = isGuest ? Colors.amber.shade800 : (isCheckedIn ? const Color(0xFF10B981) : const Color(0xFFEF4444));
    final hoursStr = isGuest ? 'N/A' : authProvider.liveHoursLogged;
    final tablesStr = assigned.isNotEmpty ? assigned.join(', ') : 'No tables assigned';

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        title: const Text(
          'Profile',
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: Color(0xFF0F172A),
          ),
        ),
        actions: [
          if (!isGuest)
            IconButton(
              icon: const Icon(Icons.edit_outlined, size: 20, color: Color(0xFF334155)),
              tooltip: 'Edit Profile',
              onPressed: () => _showEditProfileModal(context, authProvider),
            ),
          const SizedBox(width: 4),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Clean Horizontal Identity Card
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () {
                      if (GuestGuard.checkGuestRestriction(context, action: 'upload profile photo')) return;
                      _pickAndUploadPhoto(context, authProvider);
                    },
                    child: Stack(
                      alignment: Alignment.bottomRight,
                      children: [
                        UserAvatarWidget(
                          avatarUrl: user?.avatarUrl,
                          name: nameStr,
                          radius: 34,
                          border: Border.all(color: const Color(0xFFE2E8F0), width: 2),
                        ),
                        if (!isGuest)
                          Container(
                            padding: const EdgeInsets.all(5),
                            decoration: BoxDecoration(
                              color: AppColors.darkGreen,
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white, width: 1.5),
                            ),
                            child: const Icon(Icons.camera_alt, size: 12, color: Colors.white),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          nameStr,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF0F172A),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          emailStr,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF1F5F9),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                empIdStr,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF475569),
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                              decoration: BoxDecoration(
                                color: isGuest ? const Color(0xFFFEF3C7) : const Color(0xFFECFDF5),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                roleStr,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: isGuest ? const Color(0xFFB45309) : AppColors.darkGreen,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Minimal 3-Metric Shift Summary Strip
            Container(
              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: _buildStatusStat(
                      'Status',
                      statusStr,
                      Icons.verified_user_outlined,
                      isGuest ? const Color(0xFFB45309) : const Color(0xFF059669),
                    ),
                  ),
                  Container(width: 1, height: 34, color: const Color(0xFFE2E8F0)),
                  Expanded(
                    child: _buildStatusStat(
                      'Duty',
                      isGuest ? 'Guest' : (isCheckedIn ? 'On Shift' : 'Off Shift'),
                      isCheckedIn ? Icons.check_circle_outline : Icons.pause_circle_outline,
                      attendanceColor,
                    ),
                  ),
                  Container(width: 1, height: 34, color: const Color(0xFFE2E8F0)),
                  Expanded(
                    child: _buildStatusStat(
                      'Logged Today',
                      hoursStr,
                      Icons.access_time,
                      const Color(0xFF0F172A),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Clean Work Details List
            const Padding(
              padding: EdgeInsets.only(left: 4, bottom: 8),
              child: Text(
                'WORK DETAILS',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                  color: Color(0xFF64748B),
                ),
              ),
            ),
            Material(
              color: Colors.white,
              clipBehavior: Clip.antiAlias,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: const BorderSide(color: Color(0xFFE2E8F0)),
              ),
              child: Column(
                children: [
                  _buildProfileTile(
                    Icons.phone_outlined,
                    'Phone',
                    phoneStr,
                    onTap: () {
                      if (GuestGuard.checkGuestRestriction(context, action: 'edit contact number')) return;
                      _showEditProfileModal(context, authProvider);
                    },
                  ),
                  const Divider(height: 1, indent: 52, color: Color(0xFFF1F5F9)),
                  _buildProfileTile(Icons.storefront_outlined, 'Branch', branchStr),
                  const Divider(height: 1, indent: 52, color: Color(0xFFF1F5F9)),
                  _buildProfileTile(Icons.corporate_fare_outlined, 'Department', deptStr),
                  const Divider(height: 1, indent: 52, color: Color(0xFFF1F5F9)),
                  _buildProfileTile(Icons.schedule_outlined, 'Shift', shiftStr),
                  const Divider(height: 1, indent: 52, color: Color(0xFFF1F5F9)),
                  _buildProfileTile(Icons.table_restaurant_outlined, 'Assigned Tables', tablesStr),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // App Settings Card
            Material(
              color: Colors.white,
              clipBehavior: Clip.antiAlias,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: const BorderSide(color: Color(0xFFE2E8F0)),
              ),
              child: ListTile(
                leading: const Icon(Icons.settings_outlined, color: Color(0xFF334155), size: 21),
                title: const Text(
                  'App Settings',
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                ),
                subtitle: const Text(
                  'Notifications, ringtones, and cache',
                  style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                trailing: const Icon(Icons.chevron_right_rounded, color: Color(0xFF94A3B8)),
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const WaiterSettingsScreen()),
                  );
                },
              ),
            ),
            if (!isGuest) ...[
              const SizedBox(height: 12),
              Material(
                color: Colors.white,
                clipBehavior: Clip.antiAlias,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: const BorderSide(color: Color(0xFFE2E8F0)),
                ),
                child: ListTile(
                  leading: const Icon(Icons.delete_outline_rounded, color: Color(0xFFDC2626), size: 21),
                  title: const Text(
                    'Request Account Deletion',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFFDC2626)),
                  ),
                  subtitle: Text(
                    _deletionStatus == 'PENDING'
                        ? 'Pending Admin approval'
                        : (_deletionStatus == 'REJECTED'
                            ? 'Previous request rejected • Tap to submit again'
                            : 'Submit a deletion request with reason for Admin approval'),
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                  trailing: _deletionStatus == 'PENDING'
                      ? Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEF3C7),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Text(
                            'Pending',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFB45309)),
                          ),
                        )
                      : const Icon(Icons.chevron_right_rounded, color: Color(0xFFDC2626)),
                  onTap: () async {
                    if (_deletionStatus == 'PENDING') {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Your deletion request is already pending Admin approval.'),
                          backgroundColor: Color(0xFFD97706),
                        ),
                      );
                      return;
                    }
                    final messenger = ScaffoldMessenger.of(context);
                    final submitted = await Navigator.push<bool>(
                      context,
                      MaterialPageRoute(
                        builder: (_) => const RequestAccountDeletionScreen(),
                      ),
                    );
                    if (submitted == true && mounted) {
                      setState(() => _deletionStatus = 'PENDING');
                      messenger.showSnackBar(
                        const SnackBar(
                          content: Text('Deletion request submitted for Admin approval.'),
                          backgroundColor: AppColors.darkGreen,
                        ),
                      );
                    }
                  },
                ),
              ),
            ],
            const SizedBox(height: 20),

            // Clean Sign Out Action
            if (isGuest)
              SizedBox(
                height: 48,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0F4D3A),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () {
                    authProvider.exitGuestMode();
                    Navigator.of(context).pushAndRemoveUntil(
                      MaterialPageRoute(builder: (_) => const LoginScreen()),
                      (route) => false,
                    );
                  },
                  icon: const Icon(Icons.login_rounded, size: 18),
                  label: const Text('Exit Guest Mode & Sign In', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                ),
              )
            else
              SizedBox(
                height: 48,
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: const Color(0xFFDC2626),
                    side: const BorderSide(color: Color(0xFFFECACA)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () async {
                    await authProvider.logout();
                    if (context.mounted) {
                      Navigator.of(context).pushAndRemoveUntil(
                        MaterialPageRoute(builder: (_) => const LoginScreen()),
                        (route) => false,
                      );
                    }
                  },
                  icon: const Icon(Icons.logout_rounded, size: 18, color: Color(0xFFDC2626)),
                  label: const Text('Sign Out', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatusStat(String label, String value, IconData icon, Color color) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: color, size: 18),
        const SizedBox(height: 4),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
        ),
        const SizedBox(height: 1),
        Text(
          label,
          style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
        ),
      ],
    );
  }

  Widget _buildProfileTile(IconData icon, String title, String subtitle, {VoidCallback? onTap}) {
    return ListTile(
      leading: Icon(icon, color: AppColors.darkGreen, size: 22),
      title: Text(title, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
      subtitle: Text(
        subtitle,
        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
      ),
      trailing: onTap != null ? const Icon(Icons.chevron_right, size: 20, color: AppColors.textSecondary) : null,
      onTap: onTap,
    );
  }

  void _showEditProfileModal(BuildContext context, AuthProvider authProvider) {
    final user = authProvider.user;
    final nameCtrl = TextEditingController(text: user?.name ?? '');
    final phoneCtrl = TextEditingController(text: user?.phone ?? '');
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom,
              ),
              child: Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                ),
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Edit Profile Details',
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),

                    // Name Input
                    const Text('Full Name', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: AppColors.textSecondary)),
                    const SizedBox(height: 6),
                    TextField(
                      controller: nameCtrl,
                      decoration: InputDecoration(
                        hintText: 'Enter your full name',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Phone Input
                    const Text('Contact Number', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: AppColors.textSecondary)),
                    const SizedBox(height: 6),
                    TextField(
                      controller: phoneCtrl,
                      keyboardType: TextInputType.phone,
                      maxLength: 10,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: InputDecoration(
                        hintText: '10-digit mobile number',
                        prefixText: '+91 ',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        counterText: '',
                      ),
                    ),
                    const SizedBox(height: 24),

                    // Actions Row
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            onPressed: () => Navigator.pop(ctx),
                            child: const Text('Cancel'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.darkGreen,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            onPressed: isSaving
                                ? null
                                : () async {
                                    final phoneVal = phoneCtrl.text.trim();
                                    if (phoneVal.isNotEmpty && phoneVal.length != 10) {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        const SnackBar(
                                          content: Text('Contact number must be exactly 10 digits.'),
                                          backgroundColor: Colors.red,
                                        ),
                                      );
                                      return;
                                    }

                                    setModalState(() => isSaving = true);
                                    final success = await authProvider.updateProfile({
                                      'name': nameCtrl.text.trim(),
                                      'phone': phoneVal,
                                    });
                                    setModalState(() => isSaving = false);

                                    if (ctx.mounted) {
                                      Navigator.pop(ctx);
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(
                                          content: Text(
                                            success
                                                ? 'Profile updated successfully!'
                                                : (authProvider.errorMessage ?? 'Error updating profile'),
                                          ),
                                          backgroundColor: success ? AppColors.darkGreen : Colors.red,
                                        ),
                                      );
                                    }
                                  },
                            child: isSaving
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                  )
                                : const Text('Save Changes', style: TextStyle(fontWeight: FontWeight.bold)),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _pickAndUploadPhoto(BuildContext context, AuthProvider authProvider) async {
    try {
      final base64Image = await DeviceImagePicker.pickImage();
      if (base64Image != null && base64Image.isNotEmpty) {
        if (!context.mounted) return;

        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Row(
              children: [
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                ),
                SizedBox(width: 12),
                Text('Uploading profile photo...'),
              ],
            ),
            duration: Duration(seconds: 2),
            backgroundColor: AppColors.darkGreen,
          ),
        );

        final success = await authProvider.updateProfile({
          'avatarUrl': base64Image.trim(),
        });

        if (!context.mounted) return;
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success
                  ?'Profile photo updated successfully!'
                  : (authProvider.errorMessage ?? 'Error saving profile photo'),
            ),
            backgroundColor: success ? AppColors.darkGreen : Colors.red,
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to pick photo: ${e.toString()}'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }
}
