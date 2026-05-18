function carregar(){
    $.get("http://localhost:3000/tasks", tasks=>{
        $(".coluna").html("");
        tasks.forEach(t=>{
            let el = `<div class='card-task' data-id='${t.id}'>${t.titulo}</div>`;
            $("#"+t.status).append(el);
        });
        $(".coluna").sortable({
            connectWith:".coluna",
            stop:function(e,ui){
                let id=ui.item.data("id");
                let status=ui.item.parent().attr("id");
                $.ajax({
                    url:`http://localhost:3000/tasks/${id}`,
                    method:"PUT",
                    contentType:"application/json",
                    data:JSON.stringify({status})
                });
            }
        });
    });
}

function criar(){
    let titulo=prompt("Título");
    $.post("http://localhost:3000/tasks",{titulo,status:"todo"},carregar);
}

$(document).ready(carregar);
