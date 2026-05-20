function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.iIndexBuffer = gl.createBuffer();
    this.count = 0;
    this.type = gl.TRIANGLES;

    this.BufferData = function(vertices, indices) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        if (indices) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
            this.count = indices.length;
        } else {
            this.count = vertices.length / 3;
        }
    }

    this.Draw = function() {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);
        
        if (this.type === gl.TRIANGLES && this.iIndexBuffer) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
            gl.drawElements(this.type, this.count, gl.UNSIGNED_SHORT, 0);
        } else {
            gl.drawArrays(this.type, 0, this.count);
        }
    }

    this.DrawWireframe = function() {
        if (this.iIndexBuffer) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
            for (let p = 0; p < this.count; p += 3) {
                gl.drawElements(gl.LINE_LOOP, 3, gl.UNSIGNED_SHORT, p * 2);
            }
        }
    }

    
this.CreateKleinBottleSurface = function(uSteps, vSteps) {
    let vertices = [];
    let indices = [];

    const scale = 0.1; // Корекція розміру для екрана

    // === ВЕРШИНИ ===
    for (let i = 0; i <= uSteps; i++) {
        let u = i * 2 * Math.PI / uSteps; // u від 0 до 2PI
        
        for (let j = 0; j <= vSteps; j++) {
            let v = j * 2 * Math.PI / vSteps; // v від 0 до 2PI

            let x, y, z;
            let cosU = Math.cos(u);
            let sinU = Math.sin(u);
            let cosV = Math.cos(v);
            let sinV = Math.sin(v);

            // Класична математична модель пляшки Кляйна
            if (u < Math.PI) {
                x = 6 * cosU * (1 + sinU) + (4 * (1 - cosU / 2)) * cosU * cosV;
                y = 16 * sinU + (4 * (1 - cosU / 2)) * sinU * cosV;
            } else {
                x = 6 * cosU * (1 + sinU) + (4 * (1 - cosU / 2)) * Math.cos(v + Math.PI);
                y = 16 * sinU;
            }
            z = (4 * (1 - cosU / 2)) * sinV;

            // Додаємо координати з урахуванням масштабу
            vertices.push(x * scale, y * scale, z * scale);
        }
    }

    // === ІНДЕКСИ (Трикутники) ===
    const rowSize = vSteps + 1;
    for (let i = 0; i < uSteps; i++) {
        for (let j = 0; j < vSteps; j++) {
            let a = i * rowSize + j;
            let b = a + 1;
            let c = (i + 1) * rowSize + j;
            let d = c + 1;

            // Два трикутники для кожного сегмента сітки
            indices.push(a, b, c);
            indices.push(b, d, c);
        }
    }

    this.BufferData(
        new Float32Array(vertices),
        new Uint16Array(indices)
    );
}

this.CreateSphere = function(latBands, longBands, radius) {

    let vertices = [];
    let indices = [];

    for (let lat = 0; lat <= latBands; lat++) {

        let theta = lat * Math.PI / latBands;

        let sinTheta = Math.sin(theta);
        let cosTheta = Math.cos(theta);

        for (let lon = 0; lon <= longBands; lon++) {

            let phi = lon * 2 * Math.PI / longBands;

            let sinPhi = Math.sin(phi);
            let cosPhi = Math.cos(phi);

            let x = cosPhi * sinTheta;
            let y = cosTheta;
            let z = sinPhi * sinTheta;

            vertices.push(
                radius * x,
                radius * y,
                radius * z
            );
        }
    }

    for (let lat = 0; lat < latBands; lat++) {

        for (let lon = 0; lon < longBands; lon++) {

            let first = (lat * (longBands + 1)) + lon;
            let second = first + longBands + 1;

            indices.push(first, second, first + 1);

            indices.push(second, second + 1, first + 1);
        }
    }

    this.BufferData(
        new Float32Array(vertices),
        new Uint16Array(indices)
    );
}
}