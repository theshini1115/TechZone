<?php
session_start();
require_once __DIR__ . '/api/db.php';
$_SESSION['admin_id'] = 1; // fake login
$data = ['name' => 'Test', 'category' => 'Test', 'brand' => 'Test', 'price' => 10, 'stock' => 1];
$ch = curl_init('http://localhost/techzone-final/api/products.php');
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_COOKIE, "PHPSESSID=" . session_id());
$response = curl_exec($ch);
$httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
echo "HTTP $httpcode\n$response\n";
