const path = require('node:path');
const fs = require('node:fs');

const CATEGORY_UPLOAD_CREDITS = {
  1: 10,
  2: 15,
  3: 20,
  4: 30,
  5: 40,
  6: 60,
  7: 0,
};

function getUploadCreditForCategory(catId, db) {
  const numericId = Number(catId);
  if (Object.prototype.hasOwnProperty.call(CATEGORY_UPLOAD_CREDITS, numericId)) {
    return CATEGORY_UPLOAD_CREDITS[numericId];
  }
  const cat = db.prepare('SELECT points FROM od_category WHERE catid = ?').get(numericId);
  return cat ? Number(cat.points) : 0;
}

function calculateUserCredits(db, userId) {
  const userRow = db.prepare('SELECT fcredits FROM od_users WHERE uid = ?').get(userId);
  const welcomeCredits = userRow ? Number(userRow.fcredits || 0) : 0;

  const uploadRow = db
    .prepare('SELECT COALESCE(SUM(CASE WHEN status = 1 THEN credit ELSE 0 END), 0) AS total FROM files WHERE uid = ?')
    .get(userId);
  const uploadCredits = Number(uploadRow?.total || 0);

  const downloadRow = db
    .prepare('SELECT COALESCE(SUM(credit), 0) AS total FROM downloadstatus WHERE uid = ?')
    .get(userId);
  const downloadDebits = Number(downloadRow?.total || 0);

  return {
    welcomeCredits,
    uploadCredits,
    downloadDebits,
    totalCredits: welcomeCredits + uploadCredits - downloadDebits,
  };
}

function sanitizeUser(userRow, credits = null) {
  if (!userRow) return null;
  return {
    uid: userRow.uid,
    username: userRow.username,
    uemail: userRow.uemail,
    ufname: userRow.ufname,
    umname: userRow.umname,
    ulname: userRow.ulname,
    gender: userRow.gender,
    umobile: userRow.umobile,
    uaddress: userRow.uaddress,
    ucity: userRow.ucity,
    uaddpin: userRow.uaddpin,
    ustate: userRow.ustate,
    ucountry: userRow.ucountry,
    udob: userRow.udob,
    uoccupation: userRow.uoccupation,
    udepartment: userRow.udepartment,
    ucourse: userRow.ucourse,
    ustudyingyear: userRow.ustudyingyear,
    udp: userRow.udp || 'userpic.png',
    uaccopendate: userRow.uaccopendate,
    ustatus: userRow.ustatus,
    fcredits: userRow.fcredits,
    totalCredits: credits ? credits.totalCredits : undefined,
  };
}

function sanitizeAdmin(adminRow) {
  if (!adminRow) return null;
  return {
    admnid: adminRow.admnid,
    username: adminRow.username,
    fullname: adminRow.fullname,
    email: adminRow.email,
    mobileno: adminRow.mobileno,
    status: adminRow.status,
    joiningdate: adminRow.joiningdate,
  };
}

function enrichDocumentRows(db, rows) {
  const upvoteStmt = db.prepare('SELECT COUNT(*) AS cnt FROM upvote WHERE fid = ?');
  const downvoteStmt = db.prepare('SELECT COUNT(*) AS cnt FROM downvote WHERE fid = ?');
  const commentsStmt = db.prepare(`
    SELECT c.comid, c.uid, c.fid, c.comment_text, c.comdate, COALESCE(u.username, 'User') AS username
    FROM comments c
    LEFT JOIN od_users u ON c.uid = u.uid
    WHERE c.fid = ?
    ORDER BY c.comid DESC
  `);

  return rows.map((row) => {
    const upvotes = Number(upvoteStmt.get(row.fileid)?.cnt || 0);
    const downvotes = Number(downvoteStmt.get(row.fileid)?.cnt || 0);
    const comments = commentsStmt.all(row.fileid);
    return {
      ...row,
      username: row.username || 'Admin',
      udp: row.udp || 'userpic.png',
      categoryname: row.categoryname || 'Uncategorized',
      upvotes,
      downvotes,
      commentCount: comments.length,
      comments,
    };
  });
}

function resolveStoredFile(filename, dirs) {
  const safeName = path.basename(filename);
  for (const dir of dirs) {
    const fullPath = path.join(dir, safeName);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      return fullPath;
    }
  }
  return null;
}

module.exports = {
  getUploadCreditForCategory,
  calculateUserCredits,
  sanitizeUser,
  sanitizeAdmin,
  enrichDocumentRows,
  resolveStoredFile,
};

