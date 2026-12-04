export const ADMIN_BRANCHES = [
  'All Branches',
  'Jubilee Hills (Main Branch)',
  'Banjara Hills Branch',
  'Gachibowli Branch',
  'Hitech City Branch',
];

export const normalizeBranchKey = (branchName) => {
  if (!branchName) return '';
  return String(branchName)
    .toLowerCase()
    .replace(/\(main branch\)/g, '')
    .replace(/\bbranch\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const matchesBranch = (itemBranch, selectedBranch) => {
  const selKey = normalizeBranchKey(selectedBranch);
  if (!selKey || selKey === 'all branches' || selKey === 'all') {
    return true;
  }
  const rawItemBranch = itemBranch && String(itemBranch).trim() ? itemBranch : 'Jubilee Hills (Main Branch)';
  const itemKey = normalizeBranchKey(rawItemBranch);
  return itemKey === selKey || itemKey.includes(selKey) || selKey.includes(itemKey);
};
