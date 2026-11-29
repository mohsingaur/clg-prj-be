const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB_PATH = path.resolve(__dirname, '../data/mydocworld.sqlite');

function createDatabase(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = OFF;');
  initSchema(db);
  seedIfEmpty(db);
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS administrator (
      admnid INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      fullname TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      mobileno TEXT NOT NULL DEFAULT '',
      status INTEGER NOT NULL DEFAULT 1,
      joiningdate TEXT NOT NULL DEFAULT (date('now')),
      password TEXT NOT NULL DEFAULT '',
      password1 TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS od_users (
      uid INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      uemail TEXT NOT NULL DEFAULT '',
      ufname TEXT NOT NULL DEFAULT '',
      umname TEXT NOT NULL DEFAULT '',
      ulname TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      umobile TEXT NOT NULL DEFAULT '',
      uaddress TEXT NOT NULL DEFAULT '',
      ucity TEXT NOT NULL DEFAULT '',
      uaddpin TEXT NOT NULL DEFAULT '',
      ustate TEXT NOT NULL DEFAULT '',
      ucountry TEXT NOT NULL DEFAULT '',
      udob TEXT NOT NULL DEFAULT '',
      uoccupation TEXT NOT NULL DEFAULT '',
      udepartment TEXT NOT NULL DEFAULT '',
      ucourse TEXT NOT NULL DEFAULT '',
      ustudyingyear TEXT NOT NULL DEFAULT '',
      upwd TEXT NOT NULL DEFAULT '',
      upwd1 TEXT NOT NULL DEFAULT '',
      udp TEXT NOT NULL DEFAULT 'userpic.png',
      upicsize TEXT NOT NULL DEFAULT '',
      upictype TEXT NOT NULL DEFAULT '',
      uaccopendate TEXT NOT NULL DEFAULT (date('now')),
      uaccstatus INTEGER NOT NULL DEFAULT 1,
      ustatus INTEGER NOT NULL DEFAULT 1,
      fcredits INTEGER NOT NULL DEFAULT 50
    );

    CREATE TABLE IF NOT EXISTS od_category (
      catid INTEGER PRIMARY KEY AUTOINCREMENT,
      categoryname TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      catstatus INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS faculties (
      fid INTEGER PRIMARY KEY AUTOINCREMENT,
      facultyname TEXT NOT NULL,
      fac_status INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS course (
      cid INTEGER PRIMARY KEY AUTOINCREMENT,
      c_name TEXT NOT NULL,
      crs_image TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      fid INTEGER NOT NULL DEFAULT 0,
      lid INTEGER NOT NULL DEFAULT 0,
      crs_status INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS subjects (
      sid INTEGER PRIMARY KEY AUTOINCREMENT,
      sname TEXT NOT NULL,
      cid INTEGER NOT NULL DEFAULT 0,
      sub_status INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS files (
      fileid INTEGER PRIMARY KEY AUTOINCREMENT,
      uid INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      filetype TEXT NOT NULL DEFAULT '',
      filesize INTEGER NOT NULL DEFAULT 0,
      filetmpname TEXT NOT NULL DEFAULT '',
      ctid INTEGER NOT NULL DEFAULT 1,
      status INTEGER NOT NULL DEFAULT 1,
      credit INTEGER NOT NULL DEFAULT 0,
      url TEXT NOT NULL DEFAULT '',
      courseid INTEGER NOT NULL DEFAULT 0,
      subjectid INTEGER NOT NULL DEFAULT 0,
      semester INTEGER NOT NULL DEFAULT 0,
      year INTEGER NOT NULL DEFAULT 0,
      approve INTEGER NOT NULL DEFAULT 1,
      accstatus INTEGER NOT NULL DEFAULT 0,
      postdate TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      comid INTEGER PRIMARY KEY AUTOINCREMENT,
      uid INTEGER NOT NULL,
      fid INTEGER NOT NULL,
      comment_text TEXT NOT NULL,
      comdate TEXT NOT NULL DEFAULT (date('now')),
      likes INTEGER NOT NULL DEFAULT 0,
      dlikes INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS upvote (
      upvoteid INTEGER PRIMARY KEY AUTOINCREMENT,
      uid INTEGER NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      fid INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS downvote (
      downid INTEGER PRIMARY KEY AUTOINCREMENT,
      uid INTEGER NOT NULL,
      fid INTEGER NOT NULL,
      dcount INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS downloadstatus (
      did INTEGER PRIMARY KEY AUTOINCREMENT,
      uid INTEGER NOT NULL,
      fid INTEGER NOT NULL,
      cid INTEGER NOT NULL DEFAULT 0,
      credit INTEGER NOT NULL DEFAULT 0,
      downloaddate TEXT NOT NULL DEFAULT (date('now'))
    );

    CREATE TABLE IF NOT EXISTS queries (
      qid INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      querydate TEXT NOT NULL DEFAULT (date('now'))
    );
  `);
}

function seedIfEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM od_category').get();
  if (row.cnt > 0) return;

  db.exec('BEGIN;');
  try {
    const insAdmin = db.prepare(`
      INSERT INTO administrator (admnid, username, fullname, email, mobileno, status, joiningdate, password, password1)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insAdmin.run(1, 'mohsin', 'Mohsin Gaur', 'mohsin.sabir1@gmail.com', '9871048306', 1, '2017-04-24', '5d41402abc4b2a76b9719d911017c592', 'hello');

    const insCat = db.prepare('INSERT INTO od_category (catid, categoryname, points, catstatus) VALUES (?, ?, ?, ?)');
    [
      [1, 'Notes', 10, 1],
      [2, 'Assignment', 20, 1],
      [3, 'Sessional Papers', 30, 1],
      [4, 'Semester Papers', 40, 1],
      [5, 'Synopsis', 50, 1],
      [6, 'Projects', 80, 1],
      [7, 'Articles', 5, 1],
    ].forEach((r) => insCat.run(...r));

    const insFac = db.prepare('INSERT INTO faculties (fid, facultyname, fac_status) VALUES (?, ?, ?)');
    [
      [1, 'Faculty of Architecture and Ekistics', 1],
      [2, 'Faculty of Dentistry', 1],
      [4, 'Faculty of Engineering and Technology', 1],
      [5, 'Faculty of Humanities and languages', 0],
      [6, 'Faculty of Fine Arts', 0],
      [7, 'Faculty of Law', 0],
      [8, 'Faculty of Natural Sciences', 0],
      [9, 'Faculty of social Sciences', 0],
      [10, 'Faculty of Management Studies', 1],
      [11, 'My Faculty', 1],
    ].forEach((r) => insFac.run(...r));

    const insCourse = db.prepare('INSERT INTO course (cid, c_name, crs_image, mime_type, fid, lid, crs_status) VALUES (?, ?, ?, ?, ?, ?, ?)');
    [
      [1, 'Diploma In Computer Engineering', 'im1.JPG', 'image/jpeg', 4, 1, 1],
      [2, 'Diploma in Civil Engineering', 'civil1.jpg', 'image/jpeg', 4, 1, 0],
      [3, 'Diploma in Electronics Engineering', '', '', 4, 1, 0],
      [4, 'Diploma in Electrical Engineering', '', '', 4, 1, 0],
      [5, 'Diploma in Mechanical Engineering', '', '', 4, 1, 0],
      [6, 'BTech in Civil Engg', '', '', 4, 2, 0],
      [7, 'BTech in Computer Science & Engg', '', '', 4, 2, 0],
      [8, 'BTech in Electrical Engg', '', '', 4, 2, 0],
      [9, 'BTech in Electronics Engg', '', '', 4, 2, 0],
      [10, 'BTech in Mechanical Engg', '', '', 4, 2, 0],
      [11, 'Bachelor of Business administration (BBA/BBs)', 'im9.jpg', 'image/jpeg', 10, 2, 1],
      [12, 'Master of Business Administration (MBA)', '', '', 10, 3, 0],
      [13, 'Master in International Business (MIB)', '', '', 10, 3, 0],
    ].forEach((r) => insCourse.run(...r));

    const insSub = db.prepare('INSERT INTO subjects (sid, sname, cid, sub_status) VALUES (?, ?, ?, ?)');
    [
      [1, 'Applied Mathematics-I', 1, 1],
      [2, 'Communication Skill-I', 1, 1],
      [3, 'Fundamental of Computer', 1, 0],
      [4, 'Electrical & Electronics Engg', 1, 0],
      [5, 'Elements of Mechanical Engg', 1, 0],
      [6, 'Applied Mathematics-II', 1, 1],
      [7, 'Engg Chemistry and Environmental Science', 1, 0],
      [8, 'Programming in C', 1, 0],
      [9, 'Electronics devices and Application', 1, 0],
      [10, 'Applied Physics', 1, 0],
      [11, 'Computer Oriented Numerical Method', 1, 0],
      [12, 'Object Oriented Programming', 1, 0],
      [13, 'Signal and System', 1, 0],
      [14, 'Computer Architecture', 1, 0],
      [15, 'Digital Electronics', 1, 0],
      [17, 'Communication Skill-II', 1, 0],
      [18, 'Database Management System', 1, 0],
      [19, 'Operating System', 1, 0],
      [20, 'Data Structure', 1, 0],
      [21, 'Microprocessor And Microcontroller', 1, 0],
      [22, 'Computer Graphics', 1, 0],
      [23, 'Web Technology', 1, 0],
      [24, 'Data Communcation and Computer Networks', 1, 0],
      [25, 'Software Engineering', 1, 0],
      [26, 'Java Programming', 1, 0],
      [27, 'Advanced RDBMS', 1, 0],
      [28, 'Visual Programming', 1, 0],
      [29, 'Information Security and Cyber Law', 1, 0],
      [30, 'ICT Management and enterpreneurship development', 1, 0],
      [31, 'Embedded System', 1, 0],
      [32, 'Artificial Intelligence', 1, 0],
      [33, 'Mobile Computing', 1, 0],
      [34, 'Compiler Design', 7, 0],
      [35, 'Quantitative Techniques in Management', 11, 1],
      [36, 'Marketing Research', 11, 1],
      [37, 'Human Resource Management', 11, 1],
      [38, 'Financial Management', 11, 1],
      [39, 'Cost Accounting', 11, 1],
      [40, 'Applied Macro economics', 11, 1],
      [41, 'Business Environment', 11, 1],
    ].forEach((r) => insSub.run(...r));

    const insUser = db.prepare(`
      INSERT INTO od_users (uid, username, uemail, ufname, umname, ulname, gender, umobile, uaddress, ucity, uaddpin, ustate, ucountry, udob, uoccupation, udepartment, ucourse, ustudyingyear, upwd, upwd1, udp, upicsize, upictype, uaccopendate, uaccstatus, ustatus, fcredits)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    [
      [1, 'mohsin', 'mohsin.sabir1@gmail.com', 'Mujeeb', 'Ur', 'Rehman', '', '98710486306', '', '', '', '', '', '', 'Software Engineer', '', '', '', '6345a8a1d2d04d5e9f0b3fea202bbfb2', 'mohsin', '20425IMG_0515.JPG', '17599', 'image/jpeg', '2017-06-05', 0, 1, 0],
      [8, 'mohsingauri', 'mohsin.sabir1@gmail.com', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '5d41402abc4b2a76b9719d911017c592', 'hello', 'userpic.png', '', '', '2017-06-08', 0, 1, 0],
      [9, 'aas', 'aas.shameem@gmail.com', 'Aas', '', 'Muhammad', '', '9999999999', '', '', '', '', '', '2000-01-01', 'Software Developer in Google', '', '', '', '37f31694ce2528a64cfacc73c612ef06', 'aas', 'userpic.png', '25664', 'image/jpeg', '2017-06-06', 0, 1, 0],
      [10, 'mohsingaur', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'hello', 'userpic.png', '', '', '2017-06-01', 1, 1, 0],
      [11, 'test', '123@123.com', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '202cb962ac59075b964b07152d234b70', '123', 'userpic.png', '16291', 'image/jpeg', '2017-06-13', 0, 1, 50],
    ].forEach((r) => insUser.run(...r));

    const insFile = db.prepare(`
      INSERT INTO files (fileid, uid, title, description, tags, filetype, filesize, filetmpname, ctid, status, credit, url, courseid, subjectid, semester, year, approve, accstatus, postdate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    [
      [76, 1, 'Difference between Pseudo Class and Pseudo Elements', '<p><strong>Difference between Pseudo Class and Pseudo Elements</strong></p><p><strong>Pseudo Class :</strong> generally targets elements that match a certain criteria or state.</p><p><strong>Pseudo Element :</strong> generally targets a certain part of an element.</p>', 'Pseudo elements, CSS', 'image/png', 9283, '510543030download.png', 7, 1, 0, 'documents/510543030download.png', 0, 0, 0, 0, 1, 0, '2017-04-06 00:00:00'],
      [77, 1, 'Make USB as a bootable device', '<p>How to make a usb drive or pendrive as a bootable device</p><ol><li>Open Command prompt as administrator</li><li>Type Diskpart</li><li>Select disk, clean, create partition primary, format fs=ntfs quick, assign</li></ol>', 'USB, Bootable, Diskpart', 'image/jpeg', 22743, 'pap1.jpg', 7, 1, 0, 'images/pap1.jpg', 0, 0, 0, 0, 1, 0, '2017-04-07 00:00:00'],
      [87, 10, 'CS Lateral Project Group Guide', 'Complete reference guide for Computer Science lateral entry project submissions.', 'project, cs', 'application/pdf', 49530, 'CS LATERAL PROJECT GROUP-converted.pdf', 1, 1, 10, 'documents/CS LATERAL PROJECT GROUP-converted.pdf', 1, 2, 1, 2013, 1, 0, '2017-04-28 00:00:00'],
      [88, 10, 'Sessional Paper PC215', 'Previous year sessional question paper for PC215.', 'sessional, pc215', 'application/pdf', 372264, 'PC215.pdf', 3, 1, 10, 'documents/PC215.pdf', 1, 9, 2, 2014, 1, 0, '2017-04-28 00:00:00'],
      [89, 10, 'DMI Study Notes', 'Concise study notes for Digital Marketing and Informatics.', 'notes, dmi', 'text/plain', 21, 'DMI Notes.txt', 2, 1, 10, 'documents/DMI Notes.txt', 1, 3, 3, 2016, 1, 0, '2017-05-08 00:00:00'],
      [94, 10, 'SS314 Semester Question Paper', 'Official semester examination question paper SS314.', 'semester, ss314', 'application/pdf', 512974, 'SS314.pdf', 1, 1, 0, 'documents/SS314.pdf', 1, 12, 4, 2017, 1, 0, '2017-05-08 00:00:00'],
      [95, 10, 'SS315 Semester Question Paper', 'Official semester examination question paper SS315.', 'semester, ss315', 'application/pdf', 661740, 'SS315.pdf', 1, 1, 0, 'documents/SS315.pdf', 1, 18, 5, 2017, 1, 0, '2017-05-08 00:00:00'],
      [97, 10, 'MBA Semester Reference PDF', 'Postgraduate business administration reference material.', 'mba, finance', 'application/pdf', 450463, 'e bill.pdf', 1, 1, 0, 'documents/e bill.pdf', 12, 35, 3, 2014, 1, 0, '2017-05-08 00:00:00'],
      [104, 1, 'International Year 1 Schedule', 'Academic timetable and schedule document.', 'schedule, project', 'application/pdf', 129902, 'Jio Postpaid Invoice.pdf', 6, 1, 60, 'documents/Jio Postpaid Invoice.pdf', 1, 1, 1, 2017, 1, 0, '2017-05-25 00:00:00'],
      [109, 1, 'Pending Approval Sample Document', 'Sample document awaiting admin approval.', 'sample', 'image/png', 4956, '54946553download.png', 1, 1, 10, 'documents/54946553download.png', 1, 1, 1, 2017, 0, 0, '2017-06-13 00:00:00'],
      [121, 1, 'Private Draft Document', 'Private document visible only to owner.', 'private', 'image/png', 4956, '510543030download.png', 6, 0, 60, 'documents/510543030download.png', 1, 1, 1, 2017, 0, 0, '2017-06-13 00:00:00'],
    ].forEach((r) => insFile.run(...r));

    const insComment = db.prepare('INSERT INTO comments (comid, uid, fid, comment_text, comdate, likes, dlikes) VALUES (?, ?, ?, ?, ?, ?, ?)');
    [
      [1, 1, 76, 'hello dear this is testing', '2017-06-01', 0, 0],
      [2, 1, 77, 'Hi Dear, This is testing', '2017-06-01', 0, 0],
      [4, 8, 76, 'Good Article', '2017-06-02', 0, 0],
      [5, 1, 76, 'What an asset. Testing Now.', '2017-06-03', 0, 0],
      [6, 1, 88, 'Where is the title of this document.', '2017-06-04', 0, 0],
    ].forEach((r) => insComment.run(...r));

    const insUpvote = db.prepare('INSERT INTO upvote (upvoteid, uid, count, fid) VALUES (?, ?, ?, ?)');
    [
      [178, 1, 1, 87],
      [181, 1, 1, 97],
      [182, 1, 1, 95],
      [183, 9, 1, 87],
      [194, 9, 1, 97],
      [195, 9, 1, 95],
      [196, 9, 1, 94],
      [201, 9, 1, 89],
      [202, 8, 1, 77],
      [203, 8, 1, 76],
      [204, 8, 1, 88],
    ].forEach((r) => insUpvote.run(...r));

    const insDownvote = db.prepare('INSERT INTO downvote (downid, uid, fid, dcount) VALUES (?, ?, ?, ?)');
    [
      [14, 9, 89, 1],
      [15, 9, 87, 1],
      [27, 8, 76, 1],
      [28, 8, 77, 1],
    ].forEach((r) => insDownvote.run(...r));

    const insDl = db.prepare('INSERT INTO downloadstatus (did, uid, fid, cid, credit, downloaddate) VALUES (?, ?, ?, ?, ?, ?)');
    [
      [19, 1, 97, 1, 0, '2017-05-08'],
      [23, 9, 89, 2, 10, '2017-05-25'],
      [64, 1, 87, 1, 10, '2017-05-25'],
      [72, 1, 94, 1, 0, '2017-05-25'],
    ].forEach((r) => insDl.run(...r));

    const insQuery = db.prepare('INSERT INTO queries (qid, name, email, message, querydate) VALUES (?, ?, ?, ?, ?)');
    [
      [1, 'mohsin', 'mohsin.sabir1@gmail.com', 'Hello man this is testing', '2017-06-13'],
      [2, 'mohsin', 'mohsin@mydocworld.com', 'hello testing', '2017-06-13'],
    ].forEach((r) => insQuery.run(...r));

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

module.exports = {
  createDatabase,
  DEFAULT_DB_PATH,
};

