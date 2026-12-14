<?php
require_once __DIR__ . '/db.php';

session_start();
$action = $_GET['action'] ?? '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'login') {
    $data = json_decode(file_get_contents('php://input'), true);
    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';

    $stmt = $pdo->prepare('SELECT id, password_hash FROM admin_users WHERE username = ?');
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    if ($user && password_verify($password, $user['password_hash'])) {
        session_regenerate_id(true);
        $_SESSION['admin_id'] = $user['id'];
        jsonResponse(['success' => true]);
    } else {
        jsonResponse(['error' => 'Invalid credentials'], 401);
    }
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'logout') {
    session_destroy();
    jsonResponse(['success' => true]);
} elseif ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'me') {
    if (isset($_SESSION['admin_id'])) {
        jsonResponse(['success' => true]);
    } else {
        jsonResponse(['error' => 'Not logged in'], 401);
    }
} else {
    jsonResponse(['error' => 'Invalid action'], 400);
}
