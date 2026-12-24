<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class AppRecord extends Model
{
    use SoftDeletes;

    protected $table = 'app_records';
    protected $fillable = ['collection', 'record_id', 'payload', 'deleted_at'];
    protected $casts = ['payload' => 'array', 'deleted_at' => 'datetime'];
}
