<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM store_info LIMIT 1');
    $info = $stmt->fetch();
    if ($info) {
        $info['reasons'] = json_decode($info['reasons'], true);
        jsonResponse($info);
    }
    jsonResponse([], 404);
}

if ($method === 'PUT') {
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    $name = $data['name'] ?? '';
    $tagline = $data['tagline'] ?? '';
    $intro = $data['intro'] ?? '';
    $mission = $data['mission'] ?? '';
    $quality = $data['quality'] ?? '';
    $reasons = isset($data['reasons']) ? json_encode($data['reasons']) : '[]';
    $phone = $data['phone'] ?? '';
    $email = $data['email'] ?? '';
    $address = $data['address'] ?? '';
    $hours = $data['hours'] ?? '';
    
    try {
        // Assuming there is only 1 row in the table, we just update all rows (since LIMIT 1 doesn't work well without ordering)
        // or we can truncate and insert, or update where id is the first id.
        $stmt = $pdo->query('SELECT id FROM store_info LIMIT 1');
        $row = $stmt->fetch();
        if ($row) {
            $updateStmt = $pdo->prepare('UPDATE store_info SET name=?, tagline=?, intro=?, mission=?, quality=?, reasons=?, phone=?, email=?, address=?, hours=? WHERE id=?');
            $updateStmt->execute([$name, $tagline, $intro, $mission, $quality, $reasons, $phone, $email, $address, $hours, $row['id']]);
        } else {
            $insertStmt = $pdo->prepare('INSERT INTO store_info (name, tagline, intro, mission, quality, reasons, phone, email, address, hours) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $insertStmt->execute([$name, $tagline, $intro, $mission, $quality, $reasons, $phone, $email, $address, $hours]);
        }
        jsonResponse(['success' => true]);
    } catch (Exception $e) {
        file_put_contents(__DIR__ . '/error_log.txt', "PUT ShopInfo Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to update shop info: ' . $e->getMessage()], 500);
    }
}
